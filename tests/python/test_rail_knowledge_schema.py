import json
import os
import unittest
import urllib.error
import urllib.parse
import urllib.request
import uuid

URL = os.environ.get("RAIL_TEST_SUPABASE_URL", "").rstrip("/")
SERVICE_KEY = os.environ.get("RAIL_TEST_SUPABASE_SERVICE_KEY", "")
ANON_KEY = os.environ.get("RAIL_TEST_SUPABASE_ANON_KEY", "")


def request(method, path, body=None, key=SERVICE_KEY, token=None, prefer=None):
    headers = {"apikey": key, "Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    elif key:
        headers["Authorization"] = f"Bearer {key}"
    if prefer:
        headers["Prefer"] = prefer
    payload = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(f"{URL}/{path.lstrip('/')}", data=payload, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            raw = response.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:
        raw = error.read()
        raise RuntimeError(f"{error.code}: {raw.decode('utf-8', 'replace')}") from error


def table(name):
    return f"rest/v1/{name}"


def rpc(name):
    return f"rest/v1/rpc/{name}"


@unittest.skipUnless(URL and SERVICE_KEY and ANON_KEY, "disposable Supabase test credentials are not configured")
class RailKnowledgeSchemaTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.workspace_ids = []
        cls.user_ids = []
        cls.global_doc_ids = []
        cls.password = "RailTest!2026"
        cls.owner = cls.make_user("owner")
        cls.other = cls.make_user("other")
        cls.admin = cls.make_user("admin")
        cls.ws1 = cls.make_workspace("Rail test one", cls.owner["id"])
        cls.ws2 = cls.make_workspace("Rail test two", cls.other["id"])
        cls.make_membership(cls.ws1, cls.admin["id"], "admin")
        cls.item_id = cls.make_item(cls.ws1, cls.owner["id"], "Lunch promotion", "Siam Kitchen lunch promotion.")
        cls.thai_id = cls.make_item(cls.ws1, cls.owner["id"], "โปรโมชั่น", "ตรวจสอบโปรโมชั่นและราคาเมนู")
        cls.analysis_id = cls.make_document(cls.ws1, "workspace", "analyses", "Analysis note", "Owner-only analysis evidence.")
        cls.global_id = cls.make_document(None, "product", "product", "Overview help", "Approved public product help.", approved=True)

    @classmethod
    def tearDownClass(cls):
        for workspace_id in cls.workspace_ids:
            request("DELETE", f"{table('workspaces')}?id=eq.{workspace_id}")
        for document_id in cls.global_doc_ids:
            request("DELETE", f"{table('rail_knowledge_documents')}?id=eq.{document_id}")
        for user_id in cls.user_ids:
            request("DELETE", f"auth/v1/admin/users/{user_id}")

    @classmethod
    def make_user(cls, label):
        email = f"rail-{label}-{uuid.uuid4().hex}@example.test"
        user = request("POST", "auth/v1/admin/users", {"email": email, "password": cls.password, "email_confirm": True})
        cls.user_ids.append(user["id"])
        return {"id": user["id"], "email": email}

    @classmethod
    def make_workspace(cls, name, owner_id):
        rows = request("POST", table("workspaces"), {"name": name, "slug": f"rail-{uuid.uuid4().hex}", "owner_id": owner_id}, prefer="return=representation")
        workspace_id = rows[0]["id"]
        cls.workspace_ids.append(workspace_id)
        return workspace_id

    @classmethod
    def role_id(cls, workspace_id, role_name):
        query = urllib.parse.urlencode({"workspace_id": f"eq.{workspace_id}", "name": f"eq.{role_name}", "select": "id"})
        return request("GET", f"{table('workspace_roles')}?{query}")[0]["id"]

    @classmethod
    def make_membership(cls, workspace_id, user_id, role_name):
        request(
            "POST",
            table("workspace_members"),
            {"workspace_id": workspace_id, "user_id": user_id, "role_id": cls.role_id(workspace_id, role_name), "status": "active"},
            prefer="resolution=merge-duplicates,return=representation",
        )

    @classmethod
    def make_item(cls, workspace_id, user_id, keyword, body):
        url = f"https://example.test/{uuid.uuid4().hex}"
        rows = request(
            "POST",
            table("items"),
            {
                "workspace_id": workspace_id,
                "user_id": user_id,
                "keyword": keyword,
                "source": "gnews",
                "url": url,
                "canonical_url": url,
                "title": keyword,
                "body": body,
            },
            prefer="return=representation",
        )
        item_id = rows[0]["id"]
        cls.make_document(workspace_id, "workspace", "items", keyword, body, source_id=item_id)
        return item_id

    @classmethod
    def make_document(cls, workspace_id, evidence_kind, source_type, title, content, source_id=None, approved=False):
        source_key = source_id or uuid.uuid4().hex
        rows = request(
            "POST",
            table("rail_knowledge_documents"),
            {
                "workspace_id": workspace_id,
                "evidence_kind": evidence_kind,
                "source_type": source_type,
                "source_key": source_key,
                "title": title,
                "content": content,
                "approved": approved,
                "content_hash": uuid.uuid4().hex,
                "metadata": {"source": "gnews", "keyword": title},
            },
            prefer="return=representation",
        )
        document_id = rows[0]["id"]
        if workspace_id is None:
            cls.global_doc_ids.append(document_id)
        request(
            "POST",
            table("rail_knowledge_chunks"),
            {"document_id": document_id, "workspace_id": workspace_id, "chunk_index": 0, "title": title, "content": content},
            prefer="return=representation",
        )
        return document_id

    def token_for(self, user):
        return request("POST", "auth/v1/token?grant_type=password", {"email": user["email"], "password": self.password}, key=ANON_KEY)["access_token"]

    def search(self, user, workspace_id, query):
        return request(
            "POST",
            rpc("rail_search_workspace_knowledge"),
            {"p_workspace": workspace_id, "p_query": query, "p_limit": 12, "p_filters": {}},
            key=ANON_KEY,
            token=self.token_for(user),
        )

    def test_owner_retrieves_workspace_and_thai_evidence(self):
        rows = self.search(self.owner, self.ws1, "Lunch promotion")
        self.assertTrue(any(row["source_id"] == self.item_id for row in rows))
        thai = self.search(self.owner, self.ws1, "โปรโมชั่น")
        self.assertTrue(any(row["source_id"] == self.thai_id for row in thai))

    def test_cross_workspace_and_viewer_access_fail_closed(self):
        self.assertEqual(self.search(self.other, self.ws1, "Lunch promotion"), [])
        self.make_membership(self.ws1, self.other["id"], "viewer")
        self.assertEqual(self.search(self.other, self.ws1, "Lunch promotion"), [])

    def test_admin_can_read_owner_only_analysis_but_editor_cannot(self):
        self.assertTrue(any(row["title"] == "Analysis note" for row in self.search(self.admin, self.ws1, "analysis")))
        editor = self.make_user("editor")
        self.make_membership(self.ws1, editor["id"], "editor")
        self.assertEqual(self.search(editor, self.ws1, "analysis"), [])

    def test_aggregate_rpc_is_scoped_and_exact(self):
        result = request(
            "POST",
            rpc("rail_aggregate_workspace_records"),
            {
                "p_workspace": self.ws1,
                "p_query": "lunch",
                "p_operation": "count",
                "p_field": "views",
                "p_filters": {},
            },
            key=ANON_KEY,
            token=self.token_for(self.owner),
        )
        self.assertEqual(result["value"], 1)
        self.assertEqual(result["rows"], 1)
        with self.assertRaises(RuntimeError):
            request(
                "POST",
                rpc("rail_aggregate_workspace_records"),
                {
                    "p_workspace": self.ws1,
                    "p_query": "lunch",
                    "p_operation": "count",
                    "p_field": "views",
                    "p_filters": {},
                },
                key=ANON_KEY,
                token=self.token_for(self.other),
            )

    def test_global_approved_knowledge_is_public_and_updates_are_fresh(self):
        rows = request("POST", rpc("rail_search_global_knowledge"), {"p_query": "Overview help", "p_limit": 12}, key=ANON_KEY)
        self.assertTrue(any(row["title"] == "Overview help" for row in rows))
        request("PATCH", f"{table('rail_knowledge_documents')}?id=eq.{self.global_id}", {"title": "Updated help"})
        request("PATCH", f"{table('rail_knowledge_chunks')}?document_id=eq.{self.global_id}", {"title": "Updated help", "content": "Fresh public content."})
        updated = request("POST", rpc("rail_search_global_knowledge"), {"p_query": "Fresh public", "p_limit": 12}, key=ANON_KEY)
        self.assertTrue(any(row["title"] == "Updated help" for row in updated))
        request("DELETE", f"{table('rail_knowledge_documents')}?id=eq.{self.global_id}")
        deleted = request("POST", rpc("rail_search_global_knowledge"), {"p_query": "Fresh public", "p_limit": 12}, key=ANON_KEY)
        self.assertFalse(any(row["title"] == "Updated help" for row in deleted))


if __name__ == "__main__":
    unittest.main()
