"""Research planner tests: exactly four deterministic queries, TH/EN, structured failures."""

import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "backend"))

from research.planner import (  # noqa: E402
    DEFAULT_MAX_RESULTS,
    MAX_COMPETITORS,
    MAX_PAGES_PER_QUERY,
    PROVIDER,
    BusinessContext,
    Competitor,
    PlanningError,
    ResearchQuestion,
    Topic,
    known_topics,
    plan_queries,
)

COMPETITORS = (
    Competitor("Sushi House Sukhumvit", ("Sushi House",), ("https://sushi-house.example",)),
    Competitor("Ramen Taro", ("Taro Ramen",), ("https://ramen-taro.example",)),
    Competitor("Kome Kitchen", ("Kome",), ("https://kome-kitchen.example",)),
)


def lunch_topic() -> Topic:
    return known_topics()["lunch_offers"]


def menu_topic() -> Topic:
    return known_topics()["menu_pricing"]


def context(**overrides) -> BusinessContext:
    values = {
        "workspace": "ws-1",
        "business_name": "Sakura House",
        "products": ("Japanese lunch sets",),
        "audience": "Office workers in Sukhumvit",
        "city": "Bangkok",
        "market": "Thailand",
        "industry": "Japanese restaurant",
        "language": "en",
        "competitors": COMPETITORS,
        "topics": (lunch_topic(),),
    }
    values.update(overrides)
    return BusinessContext(**values)


def question(topic_id: str = "lunch_offers", text: str = "Which lunch offers should we match?"):
    return ResearchQuestion(text=text, topic_id=topic_id)


class PlanShapeTests(unittest.TestCase):
    def test_default_three_competitors_plan_four_queries_in_deterministic_order(self):
        queries = plan_queries(context(), question())
        self.assertEqual(len(queries), 4)
        self.assertEqual(len(queries), len(COMPETITORS) + 1)
        self.assertEqual(
            [query.purpose for query in queries],
            ["competitor", "competitor", "competitor", "market"],
        )
        self.assertEqual(
            [query.intended_entity for query in queries],
            ["Sushi House Sukhumvit", "Ramen Taro", "Kome Kitchen", "market:Bangkok"],
        )

    def test_planning_is_deterministic(self):
        first = plan_queries(context(), question())
        second = plan_queries(context(), question())
        self.assertEqual(first, second)
        self.assertEqual(
            [query.as_dict() for query in first], [query.as_dict() for query in second]
        )

    def test_every_query_is_bounded_and_uses_gnews(self):
        for query in plan_queries(context(), question()):
            self.assertEqual(query.provider, PROVIDER)
            self.assertEqual(query.page, 1)
            self.assertEqual(query.max_results, DEFAULT_MAX_RESULTS)
            self.assertLessEqual(query.max_results, 10)
            self.assertEqual(query.topic_id, "lunch_offers")
            self.assertEqual(query.language, "en")
            self.assertTrue(query.query.strip())
        self.assertLessEqual(MAX_PAGES_PER_QUERY, 2)

    def test_competitor_queries_combine_name_and_topic_term(self):
        queries = plan_queries(context(), question())
        for query, competitor in zip(queries[:3], COMPETITORS):
            self.assertEqual(query.intended_entity, competitor.name)
            self.assertIn(competitor.name, query.query)
            self.assertIn("lunch special", query.query)

    def test_market_query_combines_topic_city_and_industry(self):
        market = plan_queries(context(), question())[-1]
        self.assertIn("lunch special", market.query)
        self.assertIn("Bangkok", market.query)
        self.assertIn("Japanese restaurant", market.query)

    def test_one_competitor_yields_two_queries(self):
        queries = plan_queries(context(competitors=COMPETITORS[:1]), question())
        self.assertEqual(len(queries), 2)
        self.assertEqual([query.purpose for query in queries], ["competitor", "market"])
        self.assertEqual(
            [query.intended_entity for query in queries],
            [COMPETITORS[0].name, "market:Bangkok"],
        )

    def test_variable_competitor_counts_yield_bounded_plans(self):
        cases = (
            COMPETITORS[:1],
            COMPETITORS + (Competitor("Extra Place"),),
            COMPETITORS + tuple(Competitor(f"Extra {index}") for index in range(7)),
        )
        for competitors in cases:
            with self.subTest(count=len(competitors)):
                queries = plan_queries(context(competitors=competitors), question())
                self.assertEqual(len(queries), len(competitors) + 1)
                self.assertEqual(
                    [query.purpose for query in queries[:-1]],
                    ["competitor"] * len(competitors),
                )
                self.assertEqual(queries[-1].purpose, "market")
                for query in queries:
                    self.assertEqual(query.provider, PROVIDER)
                    self.assertEqual(query.page, 1)
                    self.assertEqual(query.max_results, DEFAULT_MAX_RESULTS)
                    self.assertLessEqual(query.max_results, 10)

    def test_topic_only_yields_only_the_market_query(self):
        queries = plan_queries(context(competitors=()), question())
        self.assertEqual(len(queries), 1)
        self.assertEqual(queries[0].purpose, "market")
        self.assertIn("lunch special", queries[0].query)
        self.assertIn("Bangkok", queries[0].query)
        self.assertIn("Japanese restaurant", queries[0].query)


class LanguageTests(unittest.TestCase):
    def test_english_templates_use_english_topic_terms(self):
        queries = plan_queries(context(language="en"), question())
        joined = " | ".join(query.query for query in queries)
        self.assertIn("lunch special", joined)
        self.assertNotIn("โปรโมชั่นกลางวัน", joined)

    def test_thai_templates_use_thai_topic_terms(self):
        thai_context = context(
            language="th",
            city="กรุงเทพมหานคร",
            industry="ร้านอาหารญี่ปุ่น",
        )
        queries = plan_queries(thai_context, question(text="ควรตอบสนองโปรโมชั่นกลางวันไหนดี"))
        joined = " | ".join(query.query for query in queries)
        self.assertIn("โปรโมชั่นกลางวัน", joined)
        self.assertNotIn("lunch special", joined)
        self.assertIn("กรุงเทพมหานคร", queries[-1].query)
        self.assertIn("ร้านอาหารญี่ปุ่น", queries[-1].query)


class TopicVariationTests(unittest.TestCase):
    def test_lunch_and_menu_topics_produce_different_queries(self):
        topics = (lunch_topic(), menu_topic())
        lunch_queries = plan_queries(context(topics=topics), question("lunch_offers"))
        menu_queries = plan_queries(context(topics=topics), question("menu_pricing"))
        self.assertNotEqual(
            [query.query for query in lunch_queries],
            [query.query for query in menu_queries],
        )
        self.assertIn("lunch special", lunch_queries[0].query)
        self.assertIn("menu price", menu_queries[0].query)
        for query in menu_queries:
            self.assertNotIn("lunch special", query.query)
            self.assertEqual(query.topic_id, "menu_pricing")

    def test_known_topics_catalogue_exposes_lunch_and_pricing(self):
        catalogue = known_topics()
        self.assertIn("lunch_offers", catalogue)
        self.assertIn("menu_pricing", catalogue)
        for topic in catalogue.values():
            self.assertTrue(topic.terms_th)
            self.assertTrue(topic.terms_en)
            self.assertTrue(topic.intent)
        catalogue.pop("lunch_offers")
        self.assertIn("lunch_offers", known_topics())


class StructuredFailureTests(unittest.TestCase):
    def assert_code(self, code, business_context, research_question):
        with self.assertRaises(PlanningError) as raised:
            plan_queries(business_context, research_question)
        self.assertEqual(raised.exception.code, code)
        payload = raised.exception.as_dict()
        self.assertEqual(payload["error"]["code"], code)
        self.assertFalse(payload["ok"])
        return raised.exception

    def test_topic_required_when_question_has_no_topic(self):
        self.assert_code("topic_required", context(), question(topic_id=""))

    def test_topic_required_when_no_topic_is_confirmed(self):
        exception = self.assert_code("topic_required", context(topics=()), question())
        self.assertEqual(exception.details["confirmed_topics"], [])

    def test_topic_required_when_topic_has_no_terms_for_the_language(self):
        topic = Topic(
            id="lunch_offers",
            label="Lunch offers",
            terms_th=(),
            terms_en=("lunch special",),
            intent="offer",
        )
        self.assert_code("topic_required", context(topics=(topic,), language="th"), question())

    def test_unknown_topic_is_not_guessed(self):
        self.assert_code("unknown_topic", context(), question(topic_id="dinner_offers"))

    def test_competitor_count_only_rejects_above_the_cap(self):
        self.assertEqual(len(plan_queries(context(competitors=COMPETITORS[:1]), question())), 2)
        four = COMPETITORS + (Competitor("Extra Place"),)
        self.assertEqual(len(plan_queries(context(competitors=four), question())), 5)
        ten = COMPETITORS + tuple(Competitor(f"Extra {index}") for index in range(7))
        self.assertEqual(len(plan_queries(context(competitors=ten), question())), 11)
        eleven = COMPETITORS + tuple(Competitor(f"Extra {index}") for index in range(8))
        exception = self.assert_code("competitor_count", context(competitors=eleven), question())
        self.assertEqual(exception.details["competitors"], MAX_COMPETITORS + 1)

    def test_missing_confirmations(self):
        unconfirmed = (
            COMPETITORS[0],
            Competitor("Ramen Taro", ()),
            Competitor("Kome Kitchen", confirmed=False),
        )
        self.assert_code("missing_confirmations", context(competitors=unconfirmed), question())

    def test_empty_city_and_industry(self):
        self.assert_code("empty_city", context(city="  "), question())
        self.assert_code("empty_industry", context(industry=""), question())

    def test_unsupported_language(self):
        self.assert_code("unsupported_language", context(language="fr"), question())

    def test_question_required(self):
        self.assert_code(
            "question_required", context(), ResearchQuestion(text="  ", topic_id="lunch_offers")
        )


if __name__ == "__main__":
    unittest.main()
