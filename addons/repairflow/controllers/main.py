from collections import Counter
from uuid import uuid4

from werkzeug.exceptions import NotFound
from odoo import fields, http
from odoo.http import request
from odoo.exceptions import UserError
from ..models.job import STAGES, CATEGORIES


class RepairFlow(http.Controller):
    def _jobs(self):
        env = request.env
        return (
            env["rf.job"]
            .sudo()
            .search(
                [
                    ("partner_id", "=", env.user.partner_id.id),
                    ("company_id", "=", env.company.id),
                ]
            )
        )

    def _one(self, key):
        job = self._jobs().filtered(lambda j: j.id == key)
        if not job:
            raise NotFound()
        return job

    @http.route(
        "/repairflow", type="http", auth="public", website=True, methods=["GET"]
    )
    def home(self, **kw):
        return request.render("repairflow.home", {})

    @http.route(
        "/repairflow/book",
        type="http",
        auth="user",
        website=True,
        methods=["GET", "POST"],
    )
    def book(self, **kw):
        env = request.env
        p = env.user.partner_id
        values = dict(customer=p.name, phone=p.phone or "", email=p.email or "")
        error = ""
        if request.httprequest.method == "POST":
            values.update(request.httprequest.form.to_dict())
            try:
                with env.cr.savepoint():
                    job = env["rf.job"]._book(values)
                return request.redirect(f"/my/repairs/{job.id}?created=1")
            except UserError as exc:
                error = str(exc)
        return request.render(
            "repairflow.book",
            dict(
                v=values,
                error=error,
                categories=CATEGORIES,
                today=fields.Date.context_today(p),
                token=uuid4().hex,
            ),
        )

    @http.route("/my/repairs", type="http", auth="user", website=True, methods=["GET"])
    def repairs(self, **kw):
        jobs = self._jobs()
        return request.render(
            "repairflow.repairs", dict(jobs=jobs, labels=dict(STAGES))
        )

    @http.route(
        "/my/repairs/<int:key>",
        type="http",
        auth="user",
        website=True,
        methods=["GET", "POST"],
    )
    def detail(self, key, **kw):
        j = self._one(key)
        error = ""
        if request.httprequest.method == "POST":
            form = request.httprequest.form
            try:
                with request.env.cr.savepoint():
                    j._decide(form.get("version", type=int), form.get("answer"))
                return request.redirect(f"/my/repairs/{key}")
            except UserError as e:
                error = str(e)
        route = [
            "new",
            "received",
            "assigned",
            "diagnosis",
            "quote",
            "reserved",
            "work",
            "qc",
            "ready",
            "billed",
            "done",
        ]
        if j.stage in ("waiting", "rejected", "cancel"):
            route = route[: {"waiting": 5, "rejected": 5, "cancel": 0}[j.stage]] + [
                j.stage
            ]
        return request.render(
            "repairflow.detail",
            dict(
                j=j,
                labels=dict(STAGES),
                route=route,
                error=error,
                created=kw.get("created") == "1" and j.stage == "new",
            ),
        )

    @http.route(
        "/my/repairs/<int:key>/status",
        type="http",
        auth="user",
        website=True,
        methods=["GET"],
    )
    def status(self, key, **kw):
        j = self._one(key)
        return request.make_json_response(
            {"state": j._fingerprint()}, headers=[("Cache-Control", "no-store")]
        )

    @http.route(
        "/repairflow/operations",
        type="http",
        auth="user",
        website=True,
        methods=["GET"],
    )
    def metrics(self, **kw):
        env = request.env
        if not env.user.has_group("repairflow.manager"):
            raise NotFound()
        jobs = env["rf.job"].search([("company_id", "=", env.company.id)])
        active = jobs.filtered(lambda j: j.stage not in ("done", "cancel"))
        done = jobs.filtered(lambda j: j.stage == "done")
        counts = Counter(jobs.mapped("stage"))
        load = Counter([j.tech_id.id for j in active])
        team = (
            env.ref("repairflow.tech")
            .sudo()
            .all_user_ids.filtered(lambda u: u.active and env.company in u.company_ids)
        )
        invoices = jobs.sudo().invoice_id.filtered(
            lambda i: i.state == "posted" and i.move_type == "out_invoice"
        )
        hours = sum((j.completed - j.create_date).total_seconds() for j in done) / 3600
        screens = jobs.filtered(lambda j: j.category == "screen").sudo().part_id
        cards = [
            ("All repairs", len(jobs)),
            ("Active", len(active)),
            ("Completed", len(done)),
            ("Awaiting approval", counts["quote"]),
            ("Waiting for stock", counts["waiting"]),
            ("Free screens", sum(screens.mapped("free_qty"))),
            (
                "Average time to collection",
                f"{hours / len(done):.2f} h" if done else "—",
            ),
            (
                "Posted sales before tax",
                env.company.currency_id.format(
                    sum(invoices.mapped("amount_untaxed_signed"))
                ),
            ),
        ]
        return request.render(
            "repairflow.operations",
            dict(
                cards=cards,
                team=[(u.name, load[u.id]) for u in team],
                categories=Counter(dict(CATEGORIES)[j.category] for j in jobs),
                active=active,
                labels=dict(STAGES),
            ),
        )
