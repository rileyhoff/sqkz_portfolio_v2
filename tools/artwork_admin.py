#!/usr/bin/env python3
import csv
import io
import ipaddress
import json
import mimetypes
import os
import re
import shutil
import tempfile
import unicodedata
from email import policy
from email.parser import BytesParser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse
import webbrowser


def _find_project_root():
    for candidate in Path(__file__).resolve().parents:
        if (candidate / "data" / "artworks.js").is_file():
            return candidate
    raise RuntimeError("Could not locate the project root containing data/artworks.js.")


ROOT = _find_project_root()
PORT = 8765
MAX_REQUEST_SIZE = 120 * 1024 * 1024
MAX_IMAGE_SIZE = 30 * 1024 * 1024
CSV_COLUMNS = [
    "id",
    "title",
    "dimensions",
    "medium",
    "price",
    "detail_imgs",
    "section",
    "subsection",
    "file",
]


class ArtworkAdminError(Exception):
    pass


def _read_artworks(js_text):
    try:
        array_start = js_text.index("[", js_text.index("="))
        array_end = js_text.rindex("]")
        artworks = json.loads(js_text[array_start:array_end + 1])
    except (ValueError, json.JSONDecodeError) as exc:
        raise ArtworkAdminError("Could not read data/artworks.js as an artwork list.") from exc
    if not isinstance(artworks, list) or not all(isinstance(item, dict) for item in artworks):
        raise ArtworkAdminError("data/artworks.js has an unexpected format.")
    return array_start, array_end, artworks


def _build_updated_data(root, record):
    js_path = root / "data" / "artworks.js"
    csv_path = root / "data" / "Artwork_data_js.csv"
    js_bytes = js_path.read_bytes()
    csv_bytes = csv_path.read_bytes()
    try:
        js_text = js_bytes.decode("utf-8")
        csv_text = csv_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ArtworkAdminError("The artwork data files must be UTF-8 encoded.") from exc

    array_start, array_end, artworks = _read_artworks(js_text)
    try:
        artwork_id_values = [int(item["id"]) for item in artworks]
    except (KeyError, TypeError, ValueError) as exc:
        raise ArtworkAdminError("Every artwork in data/artworks.js must have an integer ID.") from exc
    artwork_ids = set(artwork_id_values)
    if len(artwork_ids) != len(artworks):
        raise ArtworkAdminError("Artwork IDs in data/artworks.js must be unique.")
    expected_id = max(artwork_ids, default=-1) + 1
    if record["id"] != expected_id:
        raise ArtworkAdminError("Artwork data changed while this upload was being prepared. Reload and try again.")

    try:
        csv_reader = csv.DictReader(io.StringIO(csv_text, newline=""))
        if csv_reader.fieldnames != CSV_COLUMNS:
            raise ArtworkAdminError("The artwork CSV header does not match the expected columns.")
        csv_rows = list(csv_reader)
        csv_id_values = [int(row["id"]) for row in csv_rows]
        csv_ids = set(csv_id_values)
    except (KeyError, TypeError, ValueError, csv.Error) as exc:
        raise ArtworkAdminError("Could not read IDs from data/Artwork_data_js.csv.") from exc
    if len(csv_ids) != len(csv_id_values) or csv_ids != artwork_ids:
        raise ArtworkAdminError("The artwork IDs in the JS and CSV files do not match. Sync them before adding an artwork.")

    section_index = next(
        (index for index, artwork in enumerate(artworks) if artwork.get("section") == record["section"]),
        len(artworks),
    )
    artworks.insert(section_index, record)
    newline = "\r\n" if "\r\n" in js_text else "\n"
    artwork_array = json.dumps(artworks, ensure_ascii=False, indent=2).replace("\n", newline)
    updated_js = js_text[:array_start] + artwork_array + js_text[array_end + 1:]

    csv_newline = "\r\n" if "\r\n" in csv_text else "\n"
    csv_buffer = io.StringIO(newline="")
    csv_writer = csv.DictWriter(csv_buffer, fieldnames=CSV_COLUMNS, lineterminator=csv_newline)
    csv_writer.writeheader()
    rows_by_id = {int(row["id"]): row for row in csv_rows}
    rows_by_id[record["id"]] = {column: record[column] for column in CSV_COLUMNS}
    csv_writer.writerows(rows_by_id[int(artwork["id"])] for artwork in artworks)
    updated_csv = csv_buffer.getvalue()
    return updated_js.encode("utf-8"), updated_csv.encode("utf-8")


def _read_artwork_files(root):
    js_path = root / "data" / "artworks.js"
    csv_path = root / "data" / "Artwork_data_js.csv"
    try:
        js_text = js_path.read_text(encoding="utf-8")
        csv_text = csv_path.read_text(encoding="utf-8-sig")
    except (OSError, UnicodeDecodeError) as exc:
        raise ArtworkAdminError("Could not read the artwork data files.") from exc

    array_start, array_end, artworks = _read_artworks(js_text)
    try:
        csv_reader = csv.DictReader(io.StringIO(csv_text, newline=""))
        if csv_reader.fieldnames != CSV_COLUMNS:
            raise ArtworkAdminError("The artwork CSV header does not match the expected columns.")
        csv_rows = list(csv_reader)
        csv_ids = [int(row["id"]) for row in csv_rows]
        artwork_ids = [int(item["id"]) for item in artworks]
    except (KeyError, TypeError, ValueError, csv.Error) as exc:
        raise ArtworkAdminError("Could not read IDs from data/Artwork_data_js.csv.") from exc
    if len(set(artwork_ids)) != len(artwork_ids) or len(set(csv_ids)) != len(csv_ids):
        raise ArtworkAdminError("Artwork IDs in the JS and CSV files must be unique.")
    if set(csv_ids) != set(artwork_ids):
        raise ArtworkAdminError("The artwork IDs in the JS and CSV files do not match. Sync them before continuing.")
    return js_text, csv_text, array_start, array_end, artworks, {
        int(row["id"]): row for row in csv_rows
    }


def _build_reordered_data(root, ordered_ids):
    if not isinstance(ordered_ids, list) or not all(
        isinstance(artwork_id, int) and not isinstance(artwork_id, bool)
        for artwork_id in ordered_ids
    ):
        raise ArtworkAdminError("Artwork order must be a list of integer IDs.")
    js_text, csv_text, array_start, array_end, artworks, csv_rows = _read_artwork_files(root)
    artwork_by_id = {int(item["id"]): item for item in artworks}
    if len(ordered_ids) != len(artwork_by_id) or set(ordered_ids) != set(artwork_by_id):
        raise ArtworkAdminError("Artwork order is out of date. Reload the page and try again.")

    reordered_artworks = [artwork_by_id[artwork_id] for artwork_id in ordered_ids]
    updated_js = (
        js_text[:array_start]
        + json.dumps(reordered_artworks, ensure_ascii=False, indent=2)
        + js_text[array_end + 1:]
    )

    newline = "\r\n" if "\r\n" in csv_text else "\n"
    csv_buffer = io.StringIO(newline="")
    writer = csv.DictWriter(csv_buffer, fieldnames=CSV_COLUMNS, lineterminator=newline)
    writer.writeheader()
    writer.writerows(csv_rows[artwork_id] for artwork_id in ordered_ids)
    return updated_js.encode("utf-8"), csv_buffer.getvalue().encode("utf-8")


def _build_edited_data(root, artwork_id, metadata):
    if not isinstance(artwork_id, int) or isinstance(artwork_id, bool):
        raise ArtworkAdminError("Artwork ID must be an integer.")
    js_text, csv_text, array_start, array_end, artworks, csv_rows = _read_artwork_files(root)
    artwork = next((item for item in artworks if int(item["id"]) == artwork_id), None)
    if artwork is None:
        raise ArtworkAdminError("Artwork was not found. Reload and try again.")

    updated_artwork = dict(artwork)
    updated_artwork.update(metadata)
    updated_artworks = [
        updated_artwork if int(item["id"]) == artwork_id else item
        for item in artworks
    ]
    newline = "\r\n" if "\r\n" in js_text else "\n"
    updated_js = (
        js_text[:array_start]
        + json.dumps(updated_artworks, ensure_ascii=False, indent=2).replace("\n", newline)
        + js_text[array_end + 1:]
    )

    updated_csv_rows = dict(csv_rows)
    updated_csv_rows[artwork_id] = {
        column: updated_artwork[column] for column in CSV_COLUMNS
    }
    csv_newline = "\r\n" if "\r\n" in csv_text else "\n"
    csv_buffer = io.StringIO(newline="")
    writer = csv.DictWriter(csv_buffer, fieldnames=CSV_COLUMNS, lineterminator=csv_newline)
    writer.writeheader()
    writer.writerows(updated_csv_rows[int(item["id"])] for item in updated_artworks)
    return updated_js.encode("utf-8"), csv_buffer.getvalue().encode("utf-8"), updated_artwork


def _write_data_files(root, data_files):
    js_path = root / "data" / "artworks.js"
    csv_path = root / "data" / "Artwork_data_js.csv"
    stage = Path(tempfile.mkdtemp(prefix=".artwork-order-", dir=root))
    originals = {
        js_path: js_path.read_bytes(),
        csv_path: csv_path.read_bytes(),
    }
    replaced = []
    try:
        staged_js = stage / "artworks.js"
        staged_csv = stage / "Artwork_data_js.csv"
        staged_js.write_bytes(data_files[0])
        staged_csv.write_bytes(data_files[1])
        for staged_path, target in ((staged_js, js_path), (staged_csv, csv_path)):
            os.replace(staged_path, target)
            replaced.append(target)
    except OSError:
        for target in reversed(replaced):
            restore_path = stage / f"restore-{target.name}"
            restore_path.write_bytes(originals[target])
            os.replace(restore_path, target)
        raise
    finally:
        shutil.rmtree(stage)


def _admin_artworks(root):
    _, _, _, _, artworks, _ = _read_artwork_files(root)
    subsections = {"paint": [], "draw": [], "misc": []}
    items = []
    for artwork in artworks:
        section = artwork.get("section")
        if section not in subsections:
            raise ArtworkAdminError("An artwork has an unrecognized section.")
        subsection = artwork.get("subsection")
        if subsection != section and subsection not in subsections[section]:
            subsections[section].append(subsection)
        items.append({
            "id": int(artwork["id"]),
            "title": artwork.get("title", ""),
            "dimensions": artwork.get("dimensions", ""),
            "medium": artwork.get("medium", ""),
            "section": section,
            "subsection": subsection,
            "price": artwork.get("price", 0),
            "detail_imgs": artwork.get("detail_imgs", 0),
        })
    return {"subsections": subsections, "artworks": items}


def _artwork_image_path(root, artwork_id):
    js_text = (root / "data" / "artworks.js").read_text(encoding="utf-8")
    _, _, artworks = _read_artworks(js_text)
    artwork = next((item for item in artworks if item.get("id") == artwork_id), None)
    if artwork is None or artwork.get("section") not in {"paint", "draw", "misc"}:
        return None

    filename = artwork.get("file", "")
    if not isinstance(filename, str) or Path(filename).name != filename:
        return None
    section_dir = (root / "imgs" / artwork["section"]).resolve()
    file_names = [filename, unquote(filename)]
    candidates = []
    for name in dict.fromkeys(file_names):
        candidates.extend([section_dir / "500px" / name, section_dir / name])
        suffix = Path(name).suffix.lower()
        if suffix in {".jpg", ".jpeg"}:
            webp_name = str(Path(name).with_suffix(".webp"))
            candidates.extend([section_dir / "500px" / webp_name, section_dir / webp_name])
    for candidate in candidates:
        resolved = candidate.resolve()
        if resolved.is_relative_to(section_dir) and resolved.is_file():
            return resolved
    return None


def _slugify(title):
    normalized = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-z0-9]+", "-", normalized.lower()).strip("-")
    return (slug or "artwork")[:64].rstrip("-") or "artwork"


def _validate_metadata(value, allow_zero_price=False):
    if not isinstance(value, dict):
        raise ArtworkAdminError("Artwork details were missing.")

    def text_field(name):
        field = value.get(name, "")
        if not isinstance(field, str):
            raise ArtworkAdminError(f"{name.capitalize()} must be text.")
        return field.strip()

    title = text_field("title")
    dimensions = text_field("dimensions")
    medium = text_field("medium")
    section = value.get("section", "")
    subsection = text_field("subsection")
    price_value = value.get("price", "")
    price_status = value.get("price_status", "NFS")

    if not title or len(title) > 120:
        raise ArtworkAdminError("Enter a title of 1–120 characters.")
    if len(dimensions) > 80 or len(medium) > 120:
        raise ArtworkAdminError("Dimensions or medium is too long.")
    if not isinstance(section, str) or section not in {"paint", "draw", "misc"}:
        raise ArtworkAdminError("Choose paint, drawing, or miscellaneous for the section.")
    if not subsection or len(subsection) > 80:
        raise ArtworkAdminError("Enter a year or subsection.")
    if any(ord(char) < 32 for char in title + dimensions + medium + subsection):
        raise ArtworkAdminError("Artwork details cannot contain control characters.")
    price_text = str(price_value).strip()
    if price_text == "":
        if not isinstance(price_status, str) or price_status not in {"NFS", "sold", "hold"}:
            raise ArtworkAdminError("Choose NFS, sold, or hold when no price is entered.")
        price = price_status
    else:
        if isinstance(price_value, bool) or not re.fullmatch(r"[0-9]+", price_text):
            raise ArtworkAdminError("Price must be a whole number.")
        price = int(price_text)
        if price < 1 and not (allow_zero_price and price == 0):
            raise ArtworkAdminError("Enter a price greater than zero, or leave it blank and choose a status.")
    return {
        "title": title,
        "dimensions": dimensions,
        "medium": medium,
        "price": price,
        "section": section,
        "subsection": int(subsection) if subsection.isdigit() else subsection,
    }


def _is_webp(data):
    return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"


def _read_multipart(handler):
    content_type = handler.headers.get("Content-Type", "")
    if not content_type.lower().startswith("multipart/form-data;"):
        raise ArtworkAdminError("Upload must use a multipart form.")
    try:
        content_length = int(handler.headers.get("Content-Length", "0"))
    except ValueError as exc:
        raise ArtworkAdminError("Invalid upload size.") from exc
    if content_length <= 0 or content_length > MAX_REQUEST_SIZE:
        raise ArtworkAdminError("Upload is empty or larger than the 120 MB limit.")

    body = handler.rfile.read(content_length)
    try:
        content_type_bytes = content_type.encode("ascii", "strict")
    except UnicodeEncodeError as exc:
        raise ArtworkAdminError("Invalid upload content type.") from exc
    message = BytesParser(policy=policy.default).parsebytes(
        b"Content-Type: "
        + content_type_bytes
        + b"\r\nMIME-Version: 1.0\r\n\r\n"
        + body
    )
    if not message.is_multipart():
        raise ArtworkAdminError("Could not read the uploaded form.")

    fields = {}
    for part in message.iter_parts():
        name = part.get_param("name", header="content-disposition")
        if not name or name in fields:
            raise ArtworkAdminError("The upload contains missing or duplicate form fields.")
        payload = part.get_payload(decode=True) or b""
        if name == "metadata":
            try:
                fields[name] = json.loads(payload.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                raise ArtworkAdminError("Artwork details could not be read.") from exc
        elif name in {"main_1700", "main_1000", "main_500"} or re.fullmatch(r"detail_[1-9][0-9]*", name):
            if len(payload) > MAX_IMAGE_SIZE:
                raise ArtworkAdminError("An individual processed image is larger than the 30 MB limit.")
            if not _is_webp(payload):
                raise ArtworkAdminError("An image could not be converted to WebP. Try a JPEG, PNG, WebP, or AVIF image.")
            fields[name] = payload
        else:
            raise ArtworkAdminError("The upload contains an unexpected form field.")
    return fields


def _stage_and_write(root, record, assets, data_files):
    stem = Path(record["file"]).stem
    outputs = {
        f"imgs/{record['section']}/{record['file']}": assets["main_1700"],
        f"imgs/{record['section']}/1000px/{record['file']}": assets["main_1000"],
        f"imgs/{record['section']}/500px/{record['file']}": assets["main_500"],
    }
    for index in range(1, record["detail_imgs"] + 1):
        outputs[f"imgs/{record['section']}/details/{stem}/{index}.webp"] = assets[f"detail_{index}"]

    for relative_path in outputs:
        if (root / relative_path).exists():
            raise ArtworkAdminError(f"Refusing to overwrite existing file: {relative_path}")

    js_path = root / "data" / "artworks.js"
    csv_path = root / "data" / "Artwork_data_js.csv"
    stage = Path(tempfile.mkdtemp(prefix=".artwork-admin-", dir=root))
    created_files = []
    replaced_data = []
    original_data = {
        js_path: js_path.read_bytes(),
        csv_path: csv_path.read_bytes(),
    }
    try:
        for relative_path, payload in outputs.items():
            staged_path = stage / "assets" / relative_path
            staged_path.parent.mkdir(parents=True, exist_ok=True)
            staged_path.write_bytes(payload)

        staged_js = stage / "artworks.js"
        staged_csv = stage / "Artwork_data_js.csv"
        staged_js.write_bytes(data_files[0])
        staged_csv.write_bytes(data_files[1])

        for relative_path in outputs:
            target = root / relative_path
            target.parent.mkdir(parents=True, exist_ok=True)
            os.replace(stage / "assets" / relative_path, target)
            created_files.append(target)

        for staged_path, target in ((staged_js, js_path), (staged_csv, csv_path)):
            os.replace(staged_path, target)
            replaced_data.append(target)
    except OSError:
        for target in reversed(replaced_data):
            restore_path = stage / f"restore-{target.name}"
            restore_path.write_bytes(original_data[target])
            os.replace(restore_path, target)
        for target in created_files:
            target.unlink(missing_ok=True)
        raise
    finally:
        shutil.rmtree(stage)

    return list(outputs.keys()) + ["data/artworks.js", "data/Artwork_data_js.csv"]


def _make_record(root, metadata, assets):
    js_text = (root / "data" / "artworks.js").read_text(encoding="utf-8")
    _, _, artworks = _read_artworks(js_text)
    ids = [int(item["id"]) for item in artworks]
    next_id = max(ids, default=-1) + 1
    details = sorted(
        (name for name in assets if re.fullmatch(r"detail_[1-9][0-9]*", name)),
        key=lambda name: int(name.split("_")[1]),
    )
    if details != [f"detail_{index}" for index in range(1, len(details) + 1)]:
        raise ArtworkAdminError("Detail images must be numbered consecutively.")
    if len(details) > 30:
        raise ArtworkAdminError("Choose no more than 30 detail images.")
    if not all(name in assets for name in ("main_1700", "main_1000", "main_500")):
        raise ArtworkAdminError("The main image is missing one or more resized versions.")

    section_dir = root / "imgs" / metadata["section"]
    slug = _slugify(metadata["title"])
    suffix = 1
    while True:
        unique_slug = slug if suffix == 1 else f"{slug}-{suffix}"
        filename = f"{unique_slug}_SQKZ_Riley-Hoff.webp"
        stem = Path(filename).stem
        targets = [
            section_dir / filename,
            section_dir / "1000px" / filename,
            section_dir / "500px" / filename,
        ]
        if details:
            targets.append(section_dir / "details" / stem)
        if not any(target.exists() for target in targets):
            break
        suffix += 1

    record = {
        "id": next_id,
        "title": metadata["title"],
        "dimensions": metadata["dimensions"],
        "medium": metadata["medium"],
        "price": metadata["price"],
        "detail_imgs": len(details),
        "section": metadata["section"],
        "subsection": metadata["subsection"],
        "file": filename,
    }
    return record


def _build_data_files(root, record):
    return _build_updated_data(root, record)


class ArtworkAdminHandler(BaseHTTPRequestHandler):
    def _local_request(self):
        try:
            if not ipaddress.ip_address(self.client_address[0]).is_loopback:
                return False
        except ValueError:
            return False
        host = self.headers.get("Host", "")
        allowed_hosts = {f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"}
        return host in allowed_hosts

    def _send_json(self, status, value):
        body = json.dumps(value).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not self._local_request():
            self.send_error(403, "Local access only")
            return
        if self.path == "/":
            page = Path(__file__).with_name("artwork_admin.html").read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(page)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(page)
            return
        if self.path == "/api/artworks":
            try:
                self._send_json(200, _admin_artworks(ROOT))
            except ArtworkAdminError as exc:
                self._send_json(500, {"error": str(exc)})
            return
        image_match = re.fullmatch(r"/image/([0-9]+)", self.path)
        if image_match:
            try:
                image_path = _artwork_image_path(ROOT, int(image_match.group(1)))
            except (OSError, ArtworkAdminError) as exc:
                self.log_error("Could not read artwork image: %s", exc)
                self.send_error(500, "Could not read artwork image")
                return
            if image_path is None:
                self.send_error(404, "Artwork image not found")
                return
            image = image_path.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", mimetypes.guess_type(image_path.name)[0] or "application/octet-stream")
            self.send_header("Content-Length", str(len(image)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(image)
            return
        self.send_error(404)

    def do_POST(self):
        if not self._local_request():
            self._send_json(403, {"error": "Local access only."})
            return
        origin = urlparse(self.headers.get("Origin", ""))
        if (
            origin.scheme != "http"
            or origin.hostname not in {"127.0.0.1", "localhost"}
            or origin.port != self.server.server_port
        ):
            self._send_json(403, {"error": "Upload must come from this local page."})
            return
        if self.path == "/reorder":
            try:
                content_length = int(self.headers.get("Content-Length", "0"))
                if content_length <= 0 or content_length > 256 * 1024:
                    raise ArtworkAdminError("Artwork order request is empty or too large.")
                payload = json.loads(self.rfile.read(content_length).decode("utf-8"))
                if not isinstance(payload, dict):
                    raise ArtworkAdminError("Artwork order request has an invalid format.")
                data_files = _build_reordered_data(ROOT, payload.get("order"))
                _write_data_files(ROOT, data_files)
            except (ValueError, UnicodeDecodeError, ArtworkAdminError) as exc:
                self._send_json(400, {"error": str(exc) or "Artwork order request is invalid."})
                return
            except OSError as exc:
                self.log_error("Artwork order save failed: %s", exc)
                self._send_json(500, {"error": f"Could not save artwork order: {exc}"})
                return
            self._send_json(200, {"count": len(payload["order"])})
            return
        if self.path == "/edit":
            try:
                content_length = int(self.headers.get("Content-Length", "0"))
                if content_length <= 0 or content_length > 64 * 1024:
                    raise ArtworkAdminError("Artwork edit request is empty or too large.")
                payload = json.loads(self.rfile.read(content_length).decode("utf-8"))
                if not isinstance(payload, dict):
                    raise ArtworkAdminError("Artwork edit request has an invalid format.")
                metadata = _validate_metadata(payload.get("metadata"), allow_zero_price=True)
                data_files = _build_edited_data(ROOT, payload.get("id"), metadata)
                _write_data_files(ROOT, data_files[:2])
            except (ValueError, UnicodeDecodeError, ArtworkAdminError) as exc:
                self._send_json(400, {"error": str(exc) or "Artwork edit request is invalid."})
                return
            except (OSError, csv.Error) as exc:
                self.log_error("Artwork edit failed: %s", exc)
                self._send_json(500, {"error": f"Could not save artwork changes: {exc}"})
                return
            self._send_json(200, {"artwork": data_files[2]})
            return
        if self.path != "/upload":
            self._send_json(404, {"error": "Not found."})
            return

        try:
            fields = _read_multipart(self)
            metadata = _validate_metadata(fields.get("metadata"))
            assets = {name: value for name, value in fields.items() if name != "metadata"}
            record = _make_record(ROOT, metadata, assets)
            updated_data = _build_data_files(ROOT, record)
            files = _stage_and_write(ROOT, record, assets, updated_data)
        except ArtworkAdminError as exc:
            self._send_json(400, {"error": str(exc)})
            return
        except (OSError, csv.Error) as exc:
            self.log_error("Artwork upload failed: %s", exc)
            self._send_json(500, {"error": f"Could not write artwork files: {exc}"})
            return

        self._send_json(201, {"id": record["id"], "files": files, "artwork": record})

    def log_message(self, format_string, *args):
        print(f"[artwork-admin] {self.address_string()} - {format_string % args}")


def main():
    server = HTTPServer(("127.0.0.1", PORT), ArtworkAdminHandler)
    url = f"http://127.0.0.1:{PORT}/"
    print(f"Artwork uploader running locally at {url}")
    print("Press Ctrl+C to stop it. It does not publish or upload files.")
    try:
        webbrowser.open(url)
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nArtwork uploader stopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
