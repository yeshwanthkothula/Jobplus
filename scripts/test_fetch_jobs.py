"""Run from the repository root with python -m unittest scripts.test_fetch_jobs."""
import unittest
from scripts.fetch_jobs import normalize


class CollectorTest(unittest.TestCase):
    def candidate(self, location, title="Senior Product Designer", jd="Figma, research and prototypes"):
        return normalize(title, "Example", location, jd, "https://example.org/job", "Test", None)

    def test_india_design_roles_are_unscored(self):
        for title in ("Product Designer", "Senior UX/UI Designer", "UI UX Designer"):
            for location in ("Bangalore", "Remote, India", "Hybrid, Noida"):
                self.assertIsNone(self.candidate(location, title)["fit"])

    def test_rejects_unrelated_roles_and_unconfirmed_locations(self):
        for title in ("UI/UX Developer", "Software Engineer", "Product Manager", "UX Design Intern"):
            self.assertIsNone(self.candidate("Hyderabad", title))
        for place in ("Remote", "Remote except India", "London", "Worldwide", "Indiana"):
            self.assertIsNone(self.candidate(place, jd="We have a team in India."))
        self.assertIsNotNone(self.candidate("Remote", jd="Open to applicants in India."))


class BoardTest(unittest.TestCase):
    def test_public_feeds_and_expiry(self):
        from unittest.mock import patch
        from scripts import fetch_jobs as jobs
        base = dict(id=2, title="Product Designer")
        url = "https://example.org/post/2"
        jd = "Figma and prototyping"
        for source, response in [
            ("Greenhouse", {"jobs":[dict(base, location={"name":"Hyderabad, India"}, content=jd, absolute_url=url)]}),
            ("Lever", [dict(text=base["title"], id=2, categories={"location":"Hyderabad"}, lists=[{"content":jd}], hostedUrl=url)]),
            ("Ashby", {"jobs":[dict(base, location="India", descriptionPlain=jd, jobUrl=url)]}),
        ]:
            with patch.object(jobs, "get_json", return_value=response):
                items = jobs.fetch_board(source, "test", "Example")
                self.assertEqual(len(items), 1)
                self.assertEqual(items[0]["description"], jd)
                self.assertIsNone(items[0]["fit"])
                self.assertEqual(items[0]["board"], source+"/test")
        rows = {url:items[0], "manual":{"status":"Applied"}}
        with patch.object(jobs, "BOARD_GROUPS", {"Ashby":{"test":"Example"}}):
            with patch.object(jobs, "get_json", side_effect=TimeoutError):
                self.assertEqual(jobs.refresh_boards(rows)["checked"], 0)
                self.assertIn(url, rows)
            with patch.object(jobs, "get_json", return_value={"jobs":[]}):
                self.assertEqual(jobs.refresh_boards(rows)["checked"], 1)
                self.assertNotIn(url, rows)
                self.assertIn("manual", rows)
