from uuid import uuid4

from odoo import Command, fields
from odoo.exceptions import AccessError, UserError
from odoo.tests import TransactionCase, tagged


@tagged("post_install", "-at_install")
class TestWorkshop(TransactionCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()

        def person(role):
            uid = uuid4().hex
            return (
                cls.env["res.users"]
                .with_context(no_reset_password=True)
                .create(
                    {
                        "name": uid,
                        "login": uid,
                        "group_ids": [Command.set([cls.env.ref(role).id])],
                    }
                )
            )

        cls.manager = person("repairflow.manager")
        cls.tech = person("repairflow.tech")
        cls.other = person("repairflow.tech")
        cls.owner = person("base.group_portal")
        cls.stranger = person("base.group_portal")
        cls.part = cls.env["product.product"].create(
            {"name": "Test display", "is_storable": True, "lst_price": 4500}
        )
        warehouse = cls.env["stock.warehouse"].search(
            [("company_id", "=", cls.env.company.id)], limit=1
        )
        cls.env["stock.quant"]._update_available_quantity(
            cls.part, warehouse.repair_type_id.default_location_src_id, 1
        )
        cls.values = dict(
            customer="Test",
            phone="9000000000",
            email="t@example.test",
            brand="Nova",
            device="X",
            category="screen",
            issue="Glass",
            visit=str(fields.Date.today()),
            token=uuid4().hex,
        )
        cls.jobs = cls.env["rf.job"].with_user(cls.owner)

    def prepare(self):
        j = self.jobs._book(dict(self.values, token=uuid4().hex)).with_user(
            self.manager
        )
        j.action_receive()
        j.tech_id = self.tech
        t = j.with_user(self.tech)
        t.action_diagnose()
        t.write({"diagnosis": "Replace", "part_id": self.part.id, "labour": 500})
        t.action_quote()
        return j

    def approve(self, j):
        j.with_user(self.owner).sudo()._decide(j.version, "yes")

    def test_booking(self):
        j = self.jobs._book(self.values)
        self.assertEqual(j, self.jobs._book(self.values))
        for bad in [
            {"phone": "abc"},
            {"issue": ""},
            {"visit": "2000-01-01"},
            {"email": "x"},
        ]:
            with self.assertRaises(UserError):
                self.jobs._book(dict(self.values, **bad))

    def test_permissions(self):
        j = self.jobs._book(self.values).with_user(self.manager)
        j.action_receive()
        with self.assertRaises(UserError):
            j.tech_id = self.manager
        j.tech_id = self.tech
        with self.assertRaises(AccessError):
            j.with_user(self.other).action_diagnose()
        with self.assertRaises(AccessError):
            j.with_user(self.tech).tech_id = self.other
        with self.assertRaises(AccessError):
            j.with_user(self.owner).read(["name"])
        with self.assertRaises(AccessError):
            j.with_user(self.tech).write({"stage": "done"})

    def test_versions(self):
        j = self.prepare()
        with self.assertRaises(AccessError):
            j.with_user(self.stranger).sudo()._decide(1, "yes")
        with self.assertRaises(UserError):
            j.action_start()
        portal = j.with_user(self.owner).sudo()
        portal._decide(1, "no")
        self.assertEqual(j.stage, "rejected")
        j.action_diagnose()
        j.action_quote()
        with self.assertRaises(UserError):
            portal._decide(1, "yes")
        self.approve(j)
        repair = j.sudo().repair_id
        self.approve(j)
        self.assertEqual(repair, j.sudo().repair_id)
        j.action_diagnose()
        self.assertEqual(self.part.free_qty, 1)
        self.assertEqual(j.decision, "draft")

    def test_release(self):
        a, b = self.prepare(), self.prepare()
        self.approve(a)
        self.approve(b)
        self.assertEqual((a.stage, b.stage), ("reserved", "waiting"))
        with self.assertRaises(UserError):
            b.action_start()
        a.action_cancel()
        b.action_retry()
        self.assertTrue(b._full())

    def test_repair(self):
        j = self.prepare()
        self.approve(j)
        t = j.with_user(self.tech)
        t.action_start()
        t.action_check()
        with self.assertRaises(UserError):
            t.action_pass()
        t.quality = "OK"
        t.action_pass()
        self.assertEqual(self.part.qty_available, 0)
        j.action_invoice()
        move = j.sudo().invoice_id
        j.action_invoice()
        self.assertEqual(move, j.sudo().invoice_id)
        self.assertEqual(move.amount_total, j.total)
        with self.assertRaises(UserError):
            j.action_close()
        move.action_post()
        j.action_close()
        self.assertEqual(j.stage, "done")
        self.assertIn("data:image/png", j._qr())
