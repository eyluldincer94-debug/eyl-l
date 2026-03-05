from datetime import datetime, timedelta, timezone
import io
import logging
import os
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional
import uuid

import pandas as pd
from dotenv import load_dotenv
from emergentintegrations.payments.stripe.checkout import (
    CheckoutSessionRequest,
    StripeCheckout,
)
from fastapi import (
    APIRouter,
    Depends,
    FastAPI,
    File,
    Form,
    HTTPException,
    Request,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from motor.motor_asyncio import AsyncIOMotorClient
from passlib.context import CryptContext
from pydantic import BaseModel, EmailStr, Field
from starlette.middleware.cors import CORSMiddleware


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

mongo_url = os.environ["MONGO_URL"]
db_name = os.environ["DB_NAME"]
jwt_secret = os.environ["JWT_SECRET"]
access_token_expire_minutes = int(os.environ["ACCESS_TOKEN_EXPIRE_MINUTES"])
stripe_api_key = os.environ["STRIPE_API_KEY"]
backup_storage_path = os.environ["BACKUP_STORAGE_PATH"]
admin_username = os.environ["ADMIN_USERNAME"]
admin_password = os.environ["ADMIN_PASSWORD"]

client = AsyncIOMotorClient(mongo_url)
db = client[db_name]

app = FastAPI(title="Agency Command Center API")
api_router = APIRouter(prefix="/api")
security = HTTPBearer(auto_error=False)
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str
    user: Dict[str, Any]


class UserCreateRequest(BaseModel):
    username: str
    password: str
    role: Literal["admin", "customer"] = "customer"
    full_name: str
    email: Optional[EmailStr] = None
    company_ids: List[str] = []


class CompanyCreateRequest(BaseModel):
    name: str
    contact_person: str
    contact_email: Optional[EmailStr] = None
    phone: Optional[str] = ""
    notes: Optional[str] = ""


class ServiceCreateRequest(BaseModel):
    company_id: str
    service_type: Literal["domain", "hosting"]
    name: str
    provider: str
    expiry_date: str
    renewal_cost: float
    notes: Optional[str] = ""


class PaymentCreateRequest(BaseModel):
    company_id: str
    title: str
    amount: float
    currency: str = "usd"
    due_date: str
    payment_method: Literal["stripe", "paytr", "eft"] = "stripe"
    notes: Optional[str] = ""


class CheckoutSessionCreateRequest(BaseModel):
    origin_url: str


class ManualPaymentNotifyRequest(BaseModel):
    payment_method: Literal["paytr", "eft"]
    reference_code: str
    note: Optional[str] = ""


class FinanceCreateRequest(BaseModel):
    entry_type: Literal["income", "expense"]
    company_id: Optional[str] = None
    category: str
    amount: float
    entry_date: str
    note: Optional[str] = ""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def parse_iso(date_value: str) -> datetime:
    value = date_value.replace("Z", "+00:00")
    parsed = datetime.fromisoformat(value)
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def sanitize_user(user_doc: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": user_doc["id"],
        "username": user_doc["username"],
        "role": user_doc["role"],
        "full_name": user_doc.get("full_name", ""),
        "email": user_doc.get("email", ""),
        "company_ids": user_doc.get("company_ids", []),
        "created_at": user_doc.get("created_at"),
    }


def create_access_token(user_id: str, role: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=access_token_expire_minutes)
    payload = {
        "sub": user_id,
        "role": role,
        "exp": expire,
    }
    return jwt.encode(payload, jwt_secret, algorithm="HS256")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> Dict[str, Any]:
    if credentials is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Giriş gerekli")

    token = credentials.credentials
    try:
        payload = jwt.decode(token, jwt_secret, algorithms=["HS256"])
        user_id = payload.get("sub")
    except JWTError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Geçersiz token") from exc

    user = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Kullanıcı bulunamadı")
    return user


async def get_admin_user(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    if current_user["role"] != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin yetkisi gerekli")
    return current_user


def get_company_filter(user: Dict[str, Any], field_name: str = "company_id") -> Dict[str, Any]:
    if user["role"] == "admin":
        return {}
    return {field_name: {"$in": user.get("company_ids", [])}}


def user_can_access_company(user: Dict[str, Any], company_id: str) -> bool:
    return user["role"] == "admin" or company_id in user.get("company_ids", [])


async def ensure_income_entry_for_payment(payment_doc: Dict[str, Any], actor_id: str) -> None:
    existing = await db.finance_entries.find_one(
        {"source_payment_id": payment_doc["id"], "entry_type": "income"},
        {"_id": 0},
    )
    if existing:
        return

    income_entry = {
        "id": str(uuid.uuid4()),
        "entry_type": "income",
        "company_id": payment_doc["company_id"],
        "category": "Ödeme Tahsilatı",
        "amount": payment_doc["amount"],
        "entry_date": datetime.now(timezone.utc).date().isoformat(),
        "note": f"{payment_doc['title']} için otomatik tahsilat kaydı",
        "source_payment_id": payment_doc["id"],
        "created_by": actor_id,
        "created_at": now_iso(),
    }
    await db.finance_entries.insert_one(income_entry.copy())


def build_stripe_checkout(request: Request) -> StripeCheckout:
    host_url = str(request.base_url).rstrip("/")
    webhook_url = f"{host_url}/api/webhook/stripe"
    return StripeCheckout(api_key=stripe_api_key, webhook_url=webhook_url)


@api_router.get("/")
async def root() -> Dict[str, str]:
    return {"message": "Agency Command Center API çalışıyor"}


@api_router.post("/auth/login", response_model=TokenResponse)
async def login(payload: LoginRequest) -> Dict[str, Any]:
    user = await db.users.find_one(
        {
            "$or": [
                {"username": payload.username.lower().strip()},
                {"email": payload.username.lower().strip()},
            ]
        },
        {"_id": 0},
    )
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Hatalı kullanıcı adı veya şifre")

    token = create_access_token(user["id"], user["role"])
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": sanitize_user(user),
    }


@api_router.get("/auth/me")
async def auth_me(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    return sanitize_user(current_user)


@api_router.get("/users")
async def list_users(_: Dict[str, Any] = Depends(get_admin_user)) -> List[Dict[str, Any]]:
    users = await db.users.find({}, {"_id": 0, "password_hash": 0}).to_list(2000)
    return users


@api_router.post("/users")
async def create_user(payload: UserCreateRequest, _: Dict[str, Any] = Depends(get_admin_user)) -> Dict[str, Any]:
    username = payload.username.lower().strip()
    email = payload.email.lower().strip() if payload.email else None

    exists = await db.users.find_one({"$or": [{"username": username}, {"email": email}]}, {"_id": 0})
    if exists:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Kullanıcı adı veya e-posta zaten kayıtlı")

    user_doc = {
        "id": str(uuid.uuid4()),
        "username": username,
        "password_hash": hash_password(payload.password),
        "role": payload.role,
        "full_name": payload.full_name,
        "email": email,
        "company_ids": payload.company_ids,
        "created_at": now_iso(),
    }
    await db.users.insert_one(user_doc.copy())
    return sanitize_user(user_doc)


@api_router.get("/companies")
async def list_companies(current_user: Dict[str, Any] = Depends(get_current_user)) -> List[Dict[str, Any]]:
    query = {} if current_user["role"] == "admin" else {"id": {"$in": current_user.get("company_ids", [])}}
    companies = await db.companies.find(query, {"_id": 0}).to_list(2000)
    return companies


@api_router.post("/companies")
async def create_company(
    payload: CompanyCreateRequest,
    current_user: Dict[str, Any] = Depends(get_admin_user),
) -> Dict[str, Any]:
    company_doc = {
        "id": str(uuid.uuid4()),
        "name": payload.name,
        "contact_person": payload.contact_person,
        "contact_email": payload.contact_email,
        "phone": payload.phone,
        "notes": payload.notes,
        "created_by": current_user["id"],
        "created_at": now_iso(),
    }
    await db.companies.insert_one(company_doc.copy())
    return company_doc


@api_router.get("/services")
async def list_services(current_user: Dict[str, Any] = Depends(get_current_user)) -> List[Dict[str, Any]]:
    query = get_company_filter(current_user)
    services = await db.services.find(query, {"_id": 0}).sort("expiry_date", 1).to_list(2000)
    return services


@api_router.post("/services")
async def create_service(
    payload: ServiceCreateRequest,
    current_user: Dict[str, Any] = Depends(get_admin_user),
) -> Dict[str, Any]:
    company = await db.companies.find_one({"id": payload.company_id}, {"_id": 0})
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Firma bulunamadı")

    service_doc = {
        "id": str(uuid.uuid4()),
        "company_id": payload.company_id,
        "service_type": payload.service_type,
        "name": payload.name,
        "provider": payload.provider,
        "expiry_date": payload.expiry_date,
        "renewal_cost": float(f"{payload.renewal_cost:.2f}"),
        "notes": payload.notes,
        "created_by": current_user["id"],
        "created_at": now_iso(),
    }
    await db.services.insert_one(service_doc.copy())
    return service_doc


@api_router.delete("/services/{service_id}")
async def delete_service(service_id: str, _: Dict[str, Any] = Depends(get_admin_user)) -> Dict[str, str]:
    result = await db.services.delete_one({"id": service_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Servis kaydı bulunamadı")
    return {"message": "Servis kaydı silindi"}


@api_router.get("/payments")
async def list_payments(current_user: Dict[str, Any] = Depends(get_current_user)) -> List[Dict[str, Any]]:
    query = get_company_filter(current_user)
    payments = await db.payments.find(query, {"_id": 0}).sort("due_date", 1).to_list(2000)
    return payments


@api_router.post("/payments")
async def create_payment(
    payload: PaymentCreateRequest,
    current_user: Dict[str, Any] = Depends(get_admin_user),
) -> Dict[str, Any]:
    company = await db.companies.find_one({"id": payload.company_id}, {"_id": 0})
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Firma bulunamadı")

    payment_doc = {
        "id": str(uuid.uuid4()),
        "company_id": payload.company_id,
        "title": payload.title,
        "amount": float(f"{payload.amount:.2f}"),
        "currency": payload.currency.lower(),
        "due_date": payload.due_date,
        "payment_method": payload.payment_method,
        "status": "pending",
        "notes": payload.notes,
        "created_by": current_user["id"],
        "created_at": now_iso(),
        "paid_at": None,
    }
    await db.payments.insert_one(payment_doc.copy())
    return payment_doc


@api_router.post("/payments/{payment_id}/manual-notify")
async def notify_manual_payment(
    payment_id: str,
    payload: ManualPaymentNotifyRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    payment = await db.payments.find_one({"id": payment_id}, {"_id": 0})
    if not payment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ödeme kaydı bulunamadı")
    if not user_can_access_company(current_user, payment["company_id"]):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Bu ödeme kaydına erişim yok")

    tx_doc = {
        "id": str(uuid.uuid4()),
        "payment_id": payment_id,
        "session_id": None,
        "method": payload.payment_method,
        "amount": payment["amount"],
        "currency": payment.get("currency", "usd"),
        "reference_code": payload.reference_code,
        "metadata": {
            "note": payload.note or "",
            "notified_by": current_user["id"],
        },
        "status": "manual_review",
        "payment_status": "pending_review",
        "user_id": current_user["id"],
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }
    await db.payment_transactions.insert_one(tx_doc.copy())

    await db.payments.update_one(
        {"id": payment_id},
        {
            "$set": {
                "status": "manual_review",
                "manual_method": payload.payment_method,
                "manual_reference": payload.reference_code,
            }
        },
    )
    return {"message": "Ödeme bildirimi alındı, admin onayı bekleniyor"}


@api_router.post("/payments/{payment_id}/manual-confirm")
async def confirm_manual_payment(
    payment_id: str,
    current_user: Dict[str, Any] = Depends(get_admin_user),
) -> Dict[str, Any]:
    payment = await db.payments.find_one({"id": payment_id}, {"_id": 0})
    if not payment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ödeme kaydı bulunamadı")

    if payment.get("status") != "paid":
        await db.payments.update_one(
            {"id": payment_id},
            {
                "$set": {
                    "status": "paid",
                    "paid_at": now_iso(),
                }
            },
        )

    tx = await db.payment_transactions.find_one(
        {"payment_id": payment_id, "status": "manual_review"},
        {"_id": 0},
    )
    if tx:
        await db.payment_transactions.update_one(
            {"id": tx["id"]},
            {
                "$set": {
                    "status": "completed",
                    "payment_status": "paid",
                    "updated_at": now_iso(),
                }
            },
        )

    payment_after = await db.payments.find_one({"id": payment_id}, {"_id": 0})
    await ensure_income_entry_for_payment(payment_after, current_user["id"])
    return {"message": "Manuel ödeme onaylandı"}


@api_router.post("/payments/{payment_id}/checkout/session")
async def create_checkout_session(
    payment_id: str,
    payload: CheckoutSessionCreateRequest,
    request: Request,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    payment = await db.payments.find_one({"id": payment_id}, {"_id": 0})
    if not payment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ödeme kaydı bulunamadı")

    if payment["payment_method"] != "stripe":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Bu ödeme Stripe ile alınmıyor")

    if not user_can_access_company(current_user, payment["company_id"]):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Bu ödeme kaydına erişim yok")

    stripe_checkout = build_stripe_checkout(request)
    success_url = (
        f"{payload.origin_url}/app/payments"
        f"?session_id={{CHECKOUT_SESSION_ID}}&payment_id={payment_id}&status=success"
    )
    cancel_url = f"{payload.origin_url}/app/payments?payment_id={payment_id}&status=cancel"

    metadata = {
        "payment_id": payment_id,
        "company_id": payment["company_id"],
        "user_id": current_user["id"],
    }
    checkout_request = CheckoutSessionRequest(
        amount=float(f"{payment['amount']:.2f}"),
        currency=payment.get("currency", "usd"),
        success_url=success_url,
        cancel_url=cancel_url,
        metadata=metadata,
    )
    session = await stripe_checkout.create_checkout_session(checkout_request)

    transaction_doc = {
        "id": str(uuid.uuid4()),
        "payment_id": payment_id,
        "session_id": session.session_id,
        "method": "stripe",
        "amount": payment["amount"],
        "currency": payment.get("currency", "usd"),
        "metadata": metadata,
        "status": "initiated",
        "payment_status": "pending",
        "user_id": current_user["id"],
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }
    await db.payment_transactions.insert_one(transaction_doc.copy())
    await db.payments.update_one(
        {"id": payment_id},
        {"$set": {"stripe_session_id": session.session_id, "status": "pending"}},
    )
    return {"url": session.url, "session_id": session.session_id}


@api_router.get("/payments/checkout/status/{session_id}")
async def get_checkout_status(
    session_id: str,
    request: Request,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    transaction = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
    if not transaction:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="İşlem kaydı bulunamadı")

    payment_id = transaction.get("payment_id")
    payment = await db.payments.find_one({"id": payment_id}, {"_id": 0})
    if not payment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ödeme kaydı bulunamadı")
    if not user_can_access_company(current_user, payment["company_id"]):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Bu işlem kaydına erişim yok")

    stripe_checkout = build_stripe_checkout(request)
    checkout_status = await stripe_checkout.get_checkout_status(session_id)

    status_map = {
        "status": "pending",
        "payment_status": checkout_status.payment_status,
    }
    if checkout_status.payment_status == "paid":
        status_map = {"status": "completed", "payment_status": "paid"}
    elif checkout_status.status == "expired":
        status_map = {"status": "expired", "payment_status": "expired"}

    await db.payment_transactions.update_one(
        {"session_id": session_id},
        {
            "$set": {
                "status": status_map["status"],
                "payment_status": status_map["payment_status"],
                "updated_at": now_iso(),
            }
        },
    )

    if status_map["payment_status"] == "paid" and payment.get("status") != "paid":
        await db.payments.update_one(
            {"id": payment_id},
            {"$set": {"status": "paid", "paid_at": now_iso()}},
        )
        payment_after = await db.payments.find_one({"id": payment_id}, {"_id": 0})
        await ensure_income_entry_for_payment(payment_after, current_user["id"])

    return {
        "session_id": session_id,
        "status": status_map["status"],
        "payment_status": status_map["payment_status"],
        "amount_total": checkout_status.amount_total,
        "currency": checkout_status.currency,
        "metadata": checkout_status.metadata,
    }


@api_router.post("/webhook/stripe")
async def stripe_webhook(request: Request) -> Dict[str, Any]:
    stripe_checkout = build_stripe_checkout(request)
    payload_bytes = await request.body()
    signature = request.headers.get("Stripe-Signature")
    webhook_response = await stripe_checkout.handle_webhook(payload_bytes, signature)

    if webhook_response.session_id:
        status_value = "completed" if webhook_response.payment_status == "paid" else "pending"
        await db.payment_transactions.update_one(
            {"session_id": webhook_response.session_id},
            {
                "$set": {
                    "status": status_value,
                    "payment_status": webhook_response.payment_status,
                    "updated_at": now_iso(),
                }
            },
        )
    return {
        "event_type": webhook_response.event_type,
        "event_id": webhook_response.event_id,
    }


@api_router.get("/payment-transactions")
async def list_payment_transactions(current_user: Dict[str, Any] = Depends(get_current_user)) -> List[Dict[str, Any]]:
    if current_user["role"] == "admin":
        transactions = await db.payment_transactions.find({}, {"_id": 0}).sort("created_at", -1).to_list(2000)
        return transactions

    payment_query = get_company_filter(current_user)
    user_payments = await db.payments.find(payment_query, {"_id": 0, "id": 1}).to_list(2000)
    payment_ids = [payment["id"] for payment in user_payments]
    transactions = await db.payment_transactions.find(
        {"payment_id": {"$in": payment_ids}},
        {"_id": 0},
    ).sort("created_at", -1).to_list(2000)
    return transactions


@api_router.get("/finance")
async def list_finance_entries(current_user: Dict[str, Any] = Depends(get_current_user)) -> List[Dict[str, Any]]:
    query = get_company_filter(current_user)
    finance_entries = await db.finance_entries.find(query, {"_id": 0}).sort("entry_date", -1).to_list(2000)
    return finance_entries


@api_router.post("/finance")
async def create_finance_entry(
    payload: FinanceCreateRequest,
    current_user: Dict[str, Any] = Depends(get_admin_user),
) -> Dict[str, Any]:
    if payload.company_id:
        company = await db.companies.find_one({"id": payload.company_id}, {"_id": 0})
        if not company:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Firma bulunamadı")

    finance_doc = {
        "id": str(uuid.uuid4()),
        "entry_type": payload.entry_type,
        "company_id": payload.company_id,
        "category": payload.category,
        "amount": float(f"{payload.amount:.2f}"),
        "entry_date": payload.entry_date,
        "note": payload.note,
        "created_by": current_user["id"],
        "created_at": now_iso(),
    }
    await db.finance_entries.insert_one(finance_doc.copy())
    return finance_doc


@api_router.get("/dashboard/summary")
async def dashboard_summary(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    company_query = {} if current_user["role"] == "admin" else {"id": {"$in": current_user.get("company_ids", [])}}
    companies = await db.companies.find(company_query, {"_id": 0}).to_list(2000)

    services_query = get_company_filter(current_user)
    services = await db.services.find(services_query, {"_id": 0}).to_list(2000)
    payments = await db.payments.find(get_company_filter(current_user), {"_id": 0}).to_list(2000)
    finance_entries = await db.finance_entries.find(get_company_filter(current_user), {"_id": 0}).to_list(2000)

    now = datetime.now(timezone.utc)
    in_30_days = now + timedelta(days=30)
    upcoming_services: List[Dict[str, Any]] = []
    for service in services:
        expiry = parse_iso(f"{service['expiry_date']}T00:00:00+00:00")
        if now <= expiry <= in_30_days:
            days_left = (expiry.date() - now.date()).days
            upcoming_services.append({**service, "days_left": days_left})

    upcoming_services = sorted(upcoming_services, key=lambda item: item["days_left"])[:8]

    pending_payments = [payment for payment in payments if payment.get("status") in ["pending", "manual_review"]]
    paid_payments = [payment for payment in payments if payment.get("status") == "paid"]

    start_of_month = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    monthly_collected = 0.0
    for payment in paid_payments:
        paid_at = payment.get("paid_at")
        if paid_at:
            paid_dt = parse_iso(paid_at)
            if paid_dt >= start_of_month:
                monthly_collected += float(payment.get("amount", 0))

    months: List[str] = []
    for index in range(5, -1, -1):
        month_ref = (now.replace(day=15) - timedelta(days=30 * index)).strftime("%Y-%m")
        months.append(month_ref)

    monthly_map: Dict[str, Dict[str, float]] = {
        month: {"income": 0.0, "expense": 0.0} for month in months
    }
    for entry in finance_entries:
        month = entry.get("entry_date", "")[:7]
        if month in monthly_map:
            key = "income" if entry.get("entry_type") == "income" else "expense"
            monthly_map[month][key] += float(entry.get("amount", 0))

    monthly_finance = [
        {
            "month": month,
            "income": round(monthly_map[month]["income"], 2),
            "expense": round(monthly_map[month]["expense"], 2),
        }
        for month in months
    ]

    income_total = sum(float(item.get("amount", 0)) for item in finance_entries if item.get("entry_type") == "income")
    expense_total = sum(float(item.get("amount", 0)) for item in finance_entries if item.get("entry_type") == "expense")

    return {
        "stats": {
            "company_count": len(companies),
            "upcoming_expiry_count": len(upcoming_services),
            "pending_payment_count": len(pending_payments),
            "pending_payment_amount": round(sum(float(item.get("amount", 0)) for item in pending_payments), 2),
            "monthly_collected": round(monthly_collected, 2),
            "income_total": round(income_total, 2),
            "expense_total": round(expense_total, 2),
            "net_total": round(income_total - expense_total, 2),
            "paid_count": len(paid_payments),
        },
        "monthly_finance": monthly_finance,
        "upcoming_services": upcoming_services,
        "payment_breakdown": [
            {"name": "Tahsil Edilen", "value": len(paid_payments)},
            {"name": "Bekleyen", "value": len(pending_payments)},
        ],
    }


@api_router.get("/reports/excel")
async def download_excel_report(current_user: Dict[str, Any] = Depends(get_current_user)) -> StreamingResponse:
    company_query = {} if current_user["role"] == "admin" else {"id": {"$in": current_user.get("company_ids", [])}}
    companies = await db.companies.find(company_query, {"_id": 0}).to_list(2000)

    scope_filter = get_company_filter(current_user)
    services = await db.services.find(scope_filter, {"_id": 0}).to_list(2000)
    payments = await db.payments.find(scope_filter, {"_id": 0}).to_list(2000)
    finance_entries = await db.finance_entries.find(scope_filter, {"_id": 0}).to_list(2000)

    output = io.BytesIO()
    with pd.ExcelWriter(output, engine="openpyxl") as writer:
        pd.DataFrame(companies or [{"Bilgi": "Kayıt yok"}]).to_excel(writer, index=False, sheet_name="Firmalar")
        pd.DataFrame(services or [{"Bilgi": "Kayıt yok"}]).to_excel(writer, index=False, sheet_name="DomainHosting")
        pd.DataFrame(payments or [{"Bilgi": "Kayıt yok"}]).to_excel(writer, index=False, sheet_name="Odeme")
        pd.DataFrame(finance_entries or [{"Bilgi": "Kayıt yok"}]).to_excel(writer, index=False, sheet_name="GelirGider")

    output.seek(0)
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=agency-rapor.xlsx"},
    )


@api_router.post("/backups/upload")
async def upload_backup(
    company_id: str = Form(...),
    note: str = Form(""),
    file: UploadFile = File(...),
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    if not user_can_access_company(current_user, company_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Bu firmaya yedek yükleme yetkiniz yok")

    os.makedirs(backup_storage_path, exist_ok=True)
    file_id = str(uuid.uuid4())
    stored_name = f"{file_id}_{file.filename}"
    file_path = os.path.join(backup_storage_path, stored_name)
    content = await file.read()
    with open(file_path, "wb") as output_file:
        output_file.write(content)

    backup_doc = {
        "id": file_id,
        "company_id": company_id,
        "original_name": file.filename,
        "stored_name": stored_name,
        "file_size": len(content),
        "file_path": file_path,
        "note": note,
        "uploaded_by": current_user["id"],
        "uploaded_at": now_iso(),
    }
    await db.backups.insert_one(backup_doc.copy())

    return {
        "id": backup_doc["id"],
        "company_id": backup_doc["company_id"],
        "original_name": backup_doc["original_name"],
        "file_size": backup_doc["file_size"],
        "note": backup_doc["note"],
        "uploaded_by": backup_doc["uploaded_by"],
        "uploaded_at": backup_doc["uploaded_at"],
    }


@api_router.get("/backups")
async def list_backups(current_user: Dict[str, Any] = Depends(get_current_user)) -> List[Dict[str, Any]]:
    query = get_company_filter(current_user)
    backups = await db.backups.find(query, {"_id": 0, "file_path": 0, "stored_name": 0}).sort("uploaded_at", -1).to_list(2000)
    return backups


@api_router.get("/backups/{backup_id}/download")
async def download_backup(backup_id: str, current_user: Dict[str, Any] = Depends(get_current_user)) -> FileResponse:
    backup = await db.backups.find_one({"id": backup_id}, {"_id": 0})
    if not backup:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Yedek bulunamadı")
    if not user_can_access_company(current_user, backup["company_id"]):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Bu yedeğe erişim yetkiniz yok")
    if not os.path.exists(backup["file_path"]):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dosya diskte bulunamadı")

    return FileResponse(path=backup["file_path"], filename=backup["original_name"])


@api_router.delete("/backups/{backup_id}")
async def delete_backup(backup_id: str, current_user: Dict[str, Any] = Depends(get_admin_user)) -> Dict[str, str]:
    backup = await db.backups.find_one({"id": backup_id}, {"_id": 0})
    if not backup:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Yedek bulunamadı")

    if os.path.exists(backup["file_path"]):
        os.remove(backup["file_path"])
    await db.backups.delete_one({"id": backup_id})
    return {"message": "Yedek silindi"}


@app.on_event("startup")
async def initialize_data() -> None:
    os.makedirs(backup_storage_path, exist_ok=True)
    admin = await db.users.find_one({"role": "admin"}, {"_id": 0})
    if admin:
        return

    admin_doc = {
        "id": str(uuid.uuid4()),
        "username": admin_username.lower().strip(),
        "password_hash": hash_password(admin_password),
        "role": "admin",
        "full_name": "Sistem Yöneticisi",
        "email": None,
        "company_ids": [],
        "created_at": now_iso(),
    }
    await db.users.insert_one(admin_doc.copy())
    logging.getLogger(__name__).info("Varsayılan admin hesabı oluşturuldu")


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ["CORS_ORIGINS"].split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)


@app.on_event("shutdown")
async def shutdown_db_client() -> None:
    client.close()