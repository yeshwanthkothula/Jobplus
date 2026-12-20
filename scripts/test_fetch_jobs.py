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
