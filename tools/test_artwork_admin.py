import csv
import json
import tempfile
import unittest
from pathlib import Path

import artwork_admin


class ArtworkAdminTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = Path(self.temp_dir.name)
        (self.root / "data").mkdir()
        (self.root / "imgs" / "paint").mkdir(parents=True)

        self.artwork = {
            "id": 0,
            "title": "Existing",
            "dimensions": "",
            "medium": "Oil on Paper",
            "price": 0,
            "detail_imgs": 0,
            "section": "paint",
            "subsection": 2024,
            "file": "existing_SQKZ_Riley-Hoff.webp",
        }
        (self.root / "data" / "artworks.js").write_text(
            "const artworks = [\n"
            + json.dumps(self.artwork, indent=2)
            + "\n];\n",
            encoding="utf-8",
        )
        with (self.root / "data" / "Artwork_data_js.csv").open("w", newline="", encoding="utf-8") as file:
            writer = csv.writer(file)
            writer.writerow(artwork_admin.CSV_COLUMNS)
            writer.writerow([self.artwork[column] for column in artwork_admin.CSV_COLUMNS])

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_upload_adds_images_and_both_data_rows(self):
        metadata = artwork_admin._validate_metadata({
            "title": "Study, after rain",
            "dimensions": "9 x 12in",
            "medium": "Oil on Paper",
            "price": "150",
            "section": "paint",
            "subsection": "2026",
        })
        webp = b"RIFF\x04\x00\x00\x00WEBP"
        assets = {
            "main_1700": webp,
            "main_1000": webp,
            "main_500": webp,
            "detail_1": webp,
        }
        record = artwork_admin._make_record(self.root, metadata, assets)
        updated_data = artwork_admin._build_data_files(self.root, record)
        written = artwork_admin._stage_and_write(self.root, record, assets, updated_data)

        self.assertEqual(record["id"], 1)
        self.assertEqual(record["detail_imgs"], 1)
        self.assertIn("imgs/paint/500px/study-after-rain_SQKZ_Riley-Hoff.webp", written)
        self.assertIn("data/Artwork_data_js.csv", written)
        self.assertTrue((self.root / "imgs/paint/details/study-after-rain_SQKZ_Riley-Hoff/1.webp").exists())

        js_text = (self.root / "data" / "artworks.js").read_text(encoding="utf-8")
        js_records = json.loads(js_text[js_text.index("["):js_text.rindex("]") + 1])
        self.assertEqual(js_records[0]["title"], "Study, after rain")
        with (self.root / "data" / "Artwork_data_js.csv").open(newline="", encoding="utf-8") as file:
            rows = list(csv.DictReader(file))
        self.assertEqual(rows[0]["file"], record["file"])
        self.assertEqual(rows[0]["subsection"], "2026")

    def test_rejects_out_of_sync_data_files(self):
        csv_path = self.root / "data" / "Artwork_data_js.csv"
        csv_path.write_text("id,title\n0,Existing\n", encoding="utf-8")
        record = dict(self.artwork, id=1)

        with self.assertRaises(artwork_admin.ArtworkAdminError):
            artwork_admin._build_data_files(self.root, record)

    def test_edit_updates_metadata_in_both_data_files_and_preserves_images(self):
        metadata = artwork_admin._validate_metadata({
            "title": "Updated title",
            "dimensions": "12 x 16in",
            "medium": "Oil",
            "price": "250",
            "section": "draw",
            "subsection": "2026",
        })

        updated_js, updated_csv, updated_artwork = artwork_admin._build_edited_data(
            self.root, 0, metadata
        )
        artwork_admin._write_data_files(self.root, (updated_js, updated_csv))

        js_text = (self.root / "data" / "artworks.js").read_text(encoding="utf-8")
        js_records = json.loads(js_text[js_text.index("["):js_text.rindex("]") + 1])
        with (self.root / "data" / "Artwork_data_js.csv").open(newline="", encoding="utf-8") as file:
            csv_records = list(csv.DictReader(file))
        self.assertEqual(updated_artwork["id"], 0)
        self.assertEqual(updated_artwork["file"], self.artwork["file"])
        self.assertEqual(updated_artwork["detail_imgs"], self.artwork["detail_imgs"])
        self.assertEqual(js_records[0]["title"], "Updated title")
        self.assertEqual(csv_records[0]["title"], "Updated title")
        self.assertEqual(js_records[0]["section"], "draw")
        self.assertEqual(csv_records[0]["subsection"], "2026")

    def test_edit_rejects_unknown_artwork_id(self):
        metadata = artwork_admin._validate_metadata({
            "title": "Updated",
            "dimensions": "",
            "medium": "",
            "price": "",
            "section": "paint",
            "subsection": "2024",
        })

        with self.assertRaises(artwork_admin.ArtworkAdminError):
            artwork_admin._build_edited_data(self.root, 99, metadata)

    def test_edit_preserves_legacy_zero_price_without_allowing_it_for_uploads(self):
        metadata = {
            "title": "Updated",
            "dimensions": "",
            "medium": "",
            "price": "0",
            "section": "paint",
            "subsection": "2024",
        }

        with self.assertRaises(artwork_admin.ArtworkAdminError):
            artwork_admin._validate_metadata(metadata)
        valid_metadata = artwork_admin._validate_metadata(metadata, allow_zero_price=True)
        _, _, updated_artwork = artwork_admin._build_edited_data(self.root, 0, valid_metadata)
        self.assertEqual(updated_artwork["price"], 0)

    def test_blank_price_uses_gallery_status_values(self):
        metadata = {
            "title": "Status test",
            "dimensions": "",
            "medium": "",
            "section": "paint",
            "subsection": "2026",
            "price": "",
        }

        for status in ("NFS", "sold", "hold"):
            with self.subTest(status=status):
                result = artwork_admin._validate_metadata(dict(metadata, price_status=status))
                self.assertEqual(result["price"], status)

    def test_reordering_keeps_js_and_csv_in_same_order(self):
        second = dict(self.artwork, id=1, title="Second", file="second.webp")
        third = dict(self.artwork, id=2, title="Third", file="third.webp")
        js_path = self.root / "data" / "artworks.js"
        csv_path = self.root / "data" / "Artwork_data_js.csv"
        js_path.write_text(
            "const artworks = "
            + json.dumps([self.artwork, second, third], indent=2)
            + ";\n",
            encoding="utf-8",
        )
        with csv_path.open("w", newline="", encoding="utf-8") as file:
            writer = csv.writer(file)
            writer.writerow(artwork_admin.CSV_COLUMNS)
            for artwork in (self.artwork, second, third):
                writer.writerow([artwork[column] for column in artwork_admin.CSV_COLUMNS])

        data_files = artwork_admin._build_reordered_data(self.root, [2, 0, 1])
        artwork_admin._write_data_files(self.root, data_files)

        js_text = js_path.read_text(encoding="utf-8")
        js_records = json.loads(js_text[js_text.index("["):js_text.rindex("]") + 1])
        with csv_path.open(newline="", encoding="utf-8") as file:
            csv_records = list(csv.DictReader(file))
        self.assertEqual([item["id"] for item in js_records], [2, 0, 1])
        self.assertEqual([int(item["id"]) for item in csv_records], [2, 0, 1])

    def test_subsection_lists_follow_the_artwork_section(self):
        second = dict(self.artwork, id=1, section="draw", subsection=2019, title="Drawing")
        js_path = self.root / "data" / "artworks.js"
        csv_path = self.root / "data" / "Artwork_data_js.csv"
        js_path.write_text(
            "const artworks = "
            + json.dumps([self.artwork, second], indent=2)
            + ";\n",
            encoding="utf-8",
        )
        with csv_path.open("w", newline="", encoding="utf-8") as file:
            writer = csv.writer(file)
            writer.writerow(artwork_admin.CSV_COLUMNS)
            for artwork in (self.artwork, second):
                writer.writerow([artwork[column] for column in artwork_admin.CSV_COLUMNS])

        result = artwork_admin._admin_artworks(self.root)
        self.assertEqual(result["subsections"]["paint"], [2024])
        self.assertEqual(result["subsections"]["draw"], [2019])

    def test_new_artwork_is_inserted_before_first_in_its_section(self):
        drawing = dict(self.artwork, id=1, title="Drawing", section="draw", subsection=2019)
        later_painting = dict(self.artwork, id=2, title="Later painting", file="later.webp")
        artworks = [self.artwork, drawing, later_painting]
        js_path = self.root / "data" / "artworks.js"
        csv_path = self.root / "data" / "Artwork_data_js.csv"
        js_path.write_text("const artworks = " + json.dumps(artworks, indent=2) + ";\n", encoding="utf-8")
        with csv_path.open("w", newline="", encoding="utf-8") as file:
            writer = csv.writer(file)
            writer.writerow(artwork_admin.CSV_COLUMNS)
            for artwork in artworks:
                writer.writerow([artwork[column] for column in artwork_admin.CSV_COLUMNS])

        record = dict(self.artwork, id=3, title="New drawing", section="draw", subsection=2024)
        updated_js, updated_csv = artwork_admin._build_updated_data(self.root, record)
        js_records = json.loads(updated_js.decode("utf-8").split("=", 1)[1].strip().rstrip(";"))
        csv_records = list(csv.DictReader(updated_csv.decode("utf-8").splitlines()))

        self.assertEqual([item["id"] for item in js_records], [0, 3, 1, 2])
        self.assertEqual([int(item["id"]) for item in csv_records], [0, 3, 1, 2])


if __name__ == "__main__":
    unittest.main()
