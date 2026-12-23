import base64
import io
import math
import re
from datetime import date
from uuid import uuid4

import qrcode
from odoo import api, fields, models, Command
from odoo.exceptions import AccessError, UserError

STAGES = [
    ("new", "Booking received"),
    ("received", "Device received"),
    ("assigned", "Technician assigned"),
    ("diagnosis", "Diagnosis"),
    ("quote", "Awaiting approval"),
    ("rejected", "Quote declined"),
    ("waiting", "Waiting for stock"),
    ("reserved", "Part reserved"),
    ("work", "Repair in progress"),
    ("qc", "Quality check"),
    ("ready", "Ready for collection"),
    ("billed", "Invoice generated"),
    ("done", "Completed"),
    ("cancel", "Cancelled"),
]
CATEGORIES = [
    ("screen", "Broken screen"),
    ("battery", "Battery"),
    ("charging", "Charging"),
    ("other", "Other"),
]


class Gate(models.Model):
    """Serialize RepairFlow stock decisions and booking replays in this database. No user-facing access."""

    _name = "rf.gate"
    _description = "RepairFlow transaction fence"
    nonce = fields.Char()

    def _touch(self):
        # Flush a real UPDATE before reading demand. A concurrent stale
        # snapshot must retry at the Odoo request boundary (REPEATABLE READ).
        self.sudo().write({"nonce": uuid4().hex})
        self.flush_recordset(["nonce"])


class Job(models.Model):
    _name = "rf.job"
    _description = "Repair job"
    _order = "id desc"
    _check_company_auto = True

    name = fields.Char(required=True, index=True)
    company_id = fields.Many2one(
        "res.company", required=True, default=lambda s: s.env.company
    )
    currency_id = fields.Many2one(related="company_id.currency_id")
    partner_id = fields.Many2one(
        "res.partner", required=True, index=True, ondelete="restrict"
    )
    customer = fields.Char(required=True)
    phone = fields.Char(required=True)
    email = fields.Char(required=True)
    brand = fields.Char(required=True)
    device = fields.Char(required=True)
    category = fields.Selection(CATEGORIES, required=True)
    issue = fields.Text(required=True)
    visit = fields.Date(required=True)
    token = fields.Char(required=True)
    stage = fields.Selection(STAGES, default="new", required=True, index=True)
    tech_id = fields.Many2one("res.users", string="Technician", check_company=True)
    diagnosis = fields.Text()
    notes = fields.Text(string="Internal notes")
    part_id = fields.Many2one(
        "product.product", string="Replacement part", check_company=True
    )
    labour = fields.Monetary()
    part_cost = fields.Monetary()
    tax = fields.Monetary()
    total = fields.Monetary()
    version = fields.Integer()
    decision = fields.Selection(
        [("draft", "Draft"), ("sent", "Sent"), ("yes", "Approved"), ("no", "Declined")],
        default="draft",
    )
    decided_at = fields.Datetime()
    decided_by = fields.Many2one("res.users")
    repair_id = fields.Many2one("repair.order", ondelete="restrict", check_company=True)
    invoice_id = fields.Many2one(
        "account.move", ondelete="restrict", check_company=True
    )
    invoice_status = fields.Selection(related="invoice_id.state")
    quality = fields.Text(string="Quality check result")
    completed = fields.Datetime()
    history = fields.Text()
    _unique_request = models.Constraint(
        "UNIQUE(partner_id, token)", "This request was already received."
    )
    _unique_number = models.Constraint("UNIQUE(name)", "Duplicate repair number.")

    @api.model
    def _book(self, values):
        if self.env.user._is_public():
            raise AccessError("Sign in first.")
        p = self.env.user.partner_id
        v = {
            key: (values.get(key) or "").strip()
            for key in "customer phone email brand device category issue visit token".split()
        }
        if not all(v.values()) or any(
            len(x) > (1500 if k == "issue" else 150) for k, x in v.items()
        ):
            raise UserError(
                "Complete every field. Use at most 1,500 characters for the issue."
            )
        v["phone"] = re.sub(r"[ ()-]", "", v["phone"])
        if not re.fullmatch(r"\+?[0-9]{7,15}", v["phone"]) or not re.fullmatch(
            r"[^@\s]+@[^@\s]+\.[^@\s]+", v["email"]
        ):
            raise UserError(
                "Enter a valid email and a phone number with 7 to 15 digits."
            )
        if v["category"] not in dict(CATEGORIES) or not re.fullmatch(
            "[0-9a-f]{32}", v["token"]
        ):
            raise UserError("Reload the form and select a problem.")
        try:
            if date.fromisoformat(v["visit"]) < fields.Date.context_today(self):
                raise ValueError
        except ValueError:
            raise UserError("Select today or a future visit date.")
        self.env.ref("repairflow.gate")._touch()
        existing = self.sudo().search(
            [("partner_id", "=", p.id), ("token", "=", v["token"])], limit=1
        )
        if existing:
            return existing
        return self.sudo().create(
            dict(
                v,
                partner_id=p.id,
                name=self.env["ir.sequence"].sudo().next_by_code("rf.job"),
                history=f"{fields.Datetime.now()} UTC · {p.name} · Booking received",
            )
        )

    def _manager(self):
        return self.env.user.has_group("repairflow.manager")

    def _guard(self, stages, manager=False):
        self.ensure_one()
        self.check_access("write")
        if not self._manager() and (
            manager
            or self.tech_id != self.env.user
            or not self.env.user.has_group("repairflow.tech")
        ):
            raise AccessError("You cannot perform this action.")
        if self.stage not in stages.split():
            raise UserError("The repair stage does not permit this action.")

    def _save(self, event, **vals):
        self.ensure_one()
        vals["history"] = (
            self.history or ""
        ) + f"\n{fields.Datetime.now()} UTC · {self.env.user.name} · {event}"
        return super(Job, self.sudo()).write(vals)

    def write(self, vals):
        for job in self:
            job._guard(
                "received assigned diagnosis quote rejected waiting reserved work qc"
            )
            if set(vals) - {
                "tech_id",
                "diagnosis",
                "part_id",
                "labour",
                "notes",
                "quality",
            }:
                raise AccessError("Use the workflow buttons.")
            if {
                "part_id",
                "labour",
                "diagnosis",
            } & vals.keys() and job.stage != "diagnosis":
                raise UserError("Reopen the diagnosis to change a quote.")
            if "quality" in vals and job.stage != "qc":
                raise UserError("Record results at the quality check.")
            if "labour" in vals and (
                not math.isfinite(float(vals["labour"])) or float(vals["labour"]) < 0
            ):
                raise UserError("Enter a non-negative labour cost.")
            if "tech_id" in vals:
                job._guard(
                    "received assigned diagnosis quote rejected waiting reserved", True
                )
                user = self.env["res.users"].sudo().browse(vals["tech_id"]).exists()
                if (
                    not user
                    or not user.active
                    or self.env.ref("repairflow.tech") not in user.all_group_ids
                    or job.company_id not in user.company_ids
                ):
                    raise UserError("Select an active technician in this company.")
                if job.repair_id:
                    job.sudo().repair_id.user_id = user
                job._save(
                    "Assigned to " + user.name,
                    tech_id=user.id,
                    stage="assigned" if job.stage == "received" else job.stage,
                )
        return (
            super().write({k: v for k, v in vals.items() if k != "tech_id"})
            if set(vals) - {"tech_id"}
            else True
        )

    def action_receive(self):
        self._guard("new", True)
        self._save("Device received", stage="received")

    def action_diagnose(self):
        self._guard("assigned rejected quote waiting reserved")
        if self.repair_id:
            self.env.ref("repairflow.gate")._touch()
            self.sudo().repair_id.action_repair_cancel()
        self._save(
            "Diagnosis opened",
            stage="diagnosis",
            decision="draft",
            repair_id=False,
            decided_at=False,
            decided_by=False,
            total=0,
            part_cost=0,
            tax=0,
        )

    def _lines(self):
        self = self.sudo().with_company(self.company_id)
        for product, price in [
            (self.part_id, self.part_cost),
            (self.env.ref("repairflow.labour"), self.labour),
        ]:
            yield (
                product,
                price,
                product.taxes_id.filtered(lambda t: t.company_id == self.company_id),
            )

    def _totals(self):
        total = subtotal = 0
        for product, price, taxes in self._lines():
            data = taxes.compute_all(
                price,
                currency=self.currency_id,
                product=product,
                partner=self.partner_id,
            )
            total += data["total_included"]
            subtotal += data["total_excluded"]
        return self.currency_id.round(total), self.currency_id.round(total - subtotal)

    def action_quote(self):
        self._guard("diagnosis")
        part = self.sudo().part_id
        if (
            not (self.diagnosis or "").strip()
            or not part
            or not part.is_storable
            or part.tracking != "none"
            or not part.active
            or part.lst_price < 0
        ):
            raise UserError(
                "Enter a diagnosis and choose an active, untracked stock part."
            )
        self._save("Estimate prepared", part_cost=part.lst_price)
        total, tax = self._totals()
        self._save(
            f"Quote v{self.version + 1} · {part.display_name} · {total} {self.currency_id.name}",
            stage="quote",
            decision="sent",
            total=total,
            tax=tax,
            version=self.version + 1,
        )

    def _decide(self, version, answer):
        self.ensure_one()
        if self.partner_id != self.env.user.partner_id or self.env.user._is_public():
            raise AccessError("This quotation belongs to a different customer.")
        if version != self.version or answer not in ("yes", "no"):
            raise UserError("This quote has changed. Review it again.")
        if self.decision == answer:
            return
        if self.stage != "quote" or self.decision != "sent":
            raise UserError("This quotation is closed.")
        if answer == "yes" and self.currency_id.compare_amounts(
            self._totals()[0], self.total
        ):
            raise UserError("Taxes have changed. Request a new quote.")
        self._save(
            f"Quote v{version} · {answer} · {self.total} {self.currency_id.name}",
            decision=answer,
            decided_at=fields.Datetime.now(),
            decided_by=self.env.uid,
            stage="waiting" if answer == "yes" else "rejected",
        )
        if answer == "yes":
            self._reserve()

    def _full(self):
        moves = self.sudo().repair_id.move_ids.filtered(lambda m: m.state != "cancel")
        return (
            len(moves) == 1
            and moves.product_id == self.part_id
            and moves.state == "assigned"
            and moves.product_uom.compare(moves.quantity, 1) == 0
            and moves.product_uom_qty == 1
        )

    def _reserve(self):
        self.env.ref("repairflow.gate")._touch()
        job = self.sudo().with_company(self.company_id)
        repair = job.repair_id
        if not repair:
            repair = job.env["repair.order"].create(
                {
                    "partner_id": job.partner_id.id,
                    "company_id": job.company_id.id,
                    "user_id": job.tech_id.id,
                    "move_ids": [
                        Command.create(
                            {
                                "product_id": job.part_id.id,
                                "product_uom_qty": 1,
                                "repair_line_type": "add",
                                "company_id": job.company_id.id,
                                "state": "draft",
                            }
                        )
                    ],
                }
            )
            repair.action_validate()
            job._save("Repair " + repair.name, repair_id=repair.id)
        repair.action_assign()
        state = "reserved" if job._full() else "waiting"
        job._save(dict(STAGES)[state], stage=state)

    def action_retry(self):
        self._guard("waiting reserved")
        self._reserve()

    def action_start(self):
        self._guard("reserved")
        if (
            self.decision != "yes"
            or not self._full()
            or self.sudo().repair_id.state != "confirmed"
        ):
            raise UserError("Check approval and reserve the part first.")
        self.sudo().repair_id.action_repair_start()
        self._save("Repair started", stage="work")

    def action_check(self):
        self._guard("work")
        self._save("Repair finished. Check quality.", stage="qc")

    def action_pass(self):
        self._guard("qc")
        if not (self.quality or "").strip() or not self._full():
            raise UserError("Check the reservation and record the quality test.")
        self.sudo().repair_id.action_repair_end()
        self._save("Quality passed · " + self.quality, stage="ready")

    def action_invoice(self):
        self._guard("ready billed", True)
        if self.invoice_id:
            return
        job = self.sudo().with_company(self.company_id)
        lines = [
            Command.create(
                {
                    "product_id": p.id,
                    "quantity": 1,
                    "price_unit": price,
                    "tax_ids": [Command.set(taxes.ids)],
                }
            )
            for p, price, taxes in job._lines()
        ]
        move = job.env["account.move"].create(
            {
                "move_type": "out_invoice",
                "invoice_origin": job.name,
                "partner_id": job.partner_id.id,
                "company_id": job.company_id.id,
                "currency_id": job.currency_id.id,
                "invoice_date": fields.Date.context_today(job),
                "invoice_line_ids": lines,
            }
        )
        if job.currency_id.compare_amounts(move.amount_total, job.total):
            raise UserError(
                "The invoice does not match the approved total. Check taxes."
            )
        self._save("Draft invoice created", stage="billed", invoice_id=move.id)

    def action_close(self):
        self._guard("billed", True)
        invoice = self.sudo().invoice_id
        if (
            invoice.state != "posted"
            or invoice.partner_id != self.partner_id
            or invoice.currency_id != self.currency_id
            or self.currency_id.compare_amounts(invoice.amount_total, self.total)
        ):
            raise UserError("Post the matching invoice in Invoicing before collection.")
        self._save("Collected", stage="done", completed=fields.Datetime.now())

    def action_cancel(self):
        self._guard(
            "new received assigned diagnosis quote rejected waiting reserved", True
        )
        if self.repair_id:
            self.env.ref("repairflow.gate")._touch()
            self.sudo().repair_id.action_repair_cancel()
        self._save("Cancelled", stage="cancel")

    def _url(self):
        return self.get_base_url().rstrip("/") + "/my/repairs/" + str(self.id)

    def _qr(self):
        stream = io.BytesIO()
        qrcode.make(self._url()).save(stream, format="PNG")
        return "data:image/png;base64," + base64.b64encode(stream.getvalue()).decode()

    def _fingerprint(self):
        return f"{self.stage}-{self.version}-{self.invoice_status}-{self.invoice_id.payment_state}"
