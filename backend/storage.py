"""Stockage des photos produits.

STORAGE_BACKEND=local (défaut) : fichiers dans backend/uploads (ou UPLOAD_DIR).
STORAGE_BACKEND=s3             : tout service compatible S3 (AWS S3, Cloudflare R2, Backblaze B2, Supabase...).
STORAGE_BACKEND=mongo          : photos enregistrées dans MongoDB (hébergeurs sans disque persistant, sans compte S3).
"""
import os
import mimetypes
from pathlib import Path

from core import logger  # core charge aussi le fichier .env

APP_NAME = "gstore"
BACKEND = (os.environ.get("STORAGE_BACKEND") or "local").strip().lower()
UPLOAD_DIR = Path(os.environ.get("UPLOAD_DIR") or (Path(__file__).parent / "uploads")).resolve()
S3_BUCKET = os.environ.get("S3_BUCKET", "")

_s3 = None
_mongo = None


def _local_path(path: str) -> Path:
    full = (UPLOAD_DIR / path).resolve()
    if UPLOAD_DIR != full and UPLOAD_DIR not in full.parents:
        raise ValueError("Chemin invalide")
    return full


def _s3_client():
    global _s3
    if _s3 is None:
        import boto3
        _s3 = boto3.client(
            "s3",
            endpoint_url=os.environ.get("S3_ENDPOINT_URL") or None,
            region_name=os.environ.get("S3_REGION") or "auto",
            aws_access_key_id=os.environ["S3_ACCESS_KEY_ID"],
            aws_secret_access_key=os.environ["S3_SECRET_ACCESS_KEY"],
        )
    return _s3


def _mongo_files():
    global _mongo
    if _mongo is None:
        from pymongo import MongoClient
        _mongo = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]["file_blobs"]
    return _mongo


def init_storage(force: bool = False):
    if BACKEND == "mongo":
        _mongo_files().create_index("path", unique=True)
        logger.info("Stockage MongoDB prêt (collection file_blobs)")
    elif BACKEND == "s3":
        _s3_client()
        logger.info(f"Stockage S3 prêt (bucket {S3_BUCKET})")
    else:
        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        logger.info(f"Stockage local prêt : {UPLOAD_DIR}")


def put_object(path: str, data: bytes, content_type: str) -> dict:
    if BACKEND == "mongo":
        _mongo_files().replace_one({"path": path}, {"path": path, "data": data, "content_type": content_type}, upsert=True)
    elif BACKEND == "s3":
        _s3_client().put_object(Bucket=S3_BUCKET, Key=path, Body=data, ContentType=content_type)
    else:
        full = _local_path(path)
        full.parent.mkdir(parents=True, exist_ok=True)
        full.write_bytes(data)
    return {"path": path, "size": len(data)}


def get_object(path: str):
    if BACKEND == "mongo":
        doc = _mongo_files().find_one({"path": path})
        if not doc:
            raise FileNotFoundError(path)
        return doc["data"], doc["content_type"]
    if BACKEND == "s3":
        obj = _s3_client().get_object(Bucket=S3_BUCKET, Key=path)
        return obj["Body"].read(), obj.get("ContentType", "application/octet-stream")
    full = _local_path(path)
    return full.read_bytes(), mimetypes.guess_type(full.name)[0] or "application/octet-stream"
