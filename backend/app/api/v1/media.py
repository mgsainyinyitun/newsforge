import mimetypes
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.core.config import settings

router = APIRouter(prefix="/media", tags=["Media"])


def _resolve(filename: str) -> Path | None:
    if (
        not filename
        or "/" in filename
        or "\\" in filename
        or filename in {".", ".."}
        or filename.startswith(".")
        or ".." in filename
    ):
        return None
    root = (Path(settings.media_root) / "articles").resolve()
    path = (root / filename).resolve()
    if not str(path).startswith(str(root) + "/") or not path.is_file():
        return None
    return path


@router.get("/articles/{filename}")
async def article_media(filename: str):
    path = _resolve(filename)
    if path is None:
        raise HTTPException(status_code=404, detail="Media not found")
    media_type = mimetypes.guess_type(filename)[0] or "application/octet-stream"
    return FileResponse(
        path,
        media_type=media_type,
        headers={"Cache-Control": "public, max-age=86400"},
    )


@router.get("/videos/{video_id}/{filename:path}")
async def video_media(video_id: str, filename: str):
    if not video_id or "/" in video_id or "\\" in video_id or ".." in video_id:
        raise HTTPException(status_code=404, detail="Media not found")
    if not filename or filename.startswith("/") or ".." in filename or "\\" in filename:
        raise HTTPException(status_code=404, detail="Media not found")
    root = (Path(settings.media_root) / "videos" / video_id).resolve()
    path = (root / filename).resolve()
    if not str(path).startswith(str(root) + "/") or not path.is_file():
        raise HTTPException(status_code=404, detail="Media not found")
    media_type = mimetypes.guess_type(filename)[0] or "application/octet-stream"
    cache = "public, max-age=3600" if path.suffix.lower() in {".mp4", ".webm"} else "public, max-age=300"
    return FileResponse(
        path,
        media_type=media_type,
        headers={"Cache-Control": cache},
    )
