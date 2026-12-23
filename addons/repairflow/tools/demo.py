"""Run once in Odoo shell on a new disposable database only."""

import os
from uuid import uuid4
from odoo import Command, fields

if os.environ.get("RF_DEMO_DB") != env.cr.dbname or env["rf.job"].search_count([]):
    raise RuntimeError("Set RF_DEMO_DB to the name of an empty disposable database.")


def user(login, name, *roles):
    password = os.environ["RF_" + login.upper() + "_PASSWORD"]
    if len(password) < 20:
        raise ValueError("A separate generated password is required")
    return (
        env["res.users"]
        .with_context(no_reset_password=True)
        .create(
            {
                "login": login + "@example.test",
                "name": name,
                "email": login + "@example.test",
                "password": password,
                "group_ids": [Command.set([env.ref(x).id for x in roles])],
            }
        )
    )


manager = user(
    "manager", "Workshop manager", "repairflow.manager", "account.group_account_invoice"
)
techs = [
    user("dev", "Dev Kumar", "repairflow.tech"),
    user("isha", "Isha Das", "repairflow.tech"),
]
owners = [
    user("aarav", "Aarav Sharma", "base.group_portal"),
    user("priya", "Priya Singh", "base.group_portal"),
]
part = env["product.product"].create(
    {
        "name": "Compatible OLED display",
        "default_code": "RF-OLED",
        "is_storable": True,
        "lst_price": 4500,
        "company_id": env.company.id,
    }
)
warehouse = env["stock.warehouse"].search(
    [("company_id", "=", env.company.id)], limit=1
)
location = warehouse.repair_type_id.default_location_src_id
quant = (
    env["stock.quant"]
    .with_context(inventory_mode=True)
    .create(
        {"product_id": part.id, "location_id": location.id, "inventory_quantity": 3}
    )
)
quant.action_apply_inventory()
for i in range(4):
    owner, tech = owners[i % 2], techs[i % 2]
    j = (
        env["rf.job"]
        .with_user(owner)
        ._book(
            dict(
                customer=owner.name,
                phone="900000000" + str(i),
                email=owner.email,
                brand="Nova",
                device="N6",
                category="screen",
                issue="Cracked display after a fall.",
                visit=str(fields.Date.today()),
                token=uuid4().hex,
            )
        )
    )
    m = j.with_user(manager)
    m.action_receive()
    m.write({"tech_id": tech.id})
    t = j.with_user(tech)
    t.action_diagnose()
    t.write(
        {
            "diagnosis": "Replace the OLED display. Frame intact.",
            "part_id": part.id,
            "labour": 500,
        }
    )
    t.action_quote()
    if i >= 2:
        j.with_user(owner).sudo()._decide(1, "yes")
        t.action_start()
        t.action_check()
        t.quality = "Touch input and brightness passed."
        t.action_pass()
        m.action_invoice()
        j.invoice_id.action_post()
        m.action_close()
    print(j.name, j.stage, j.total)
assert part.free_qty == 1, part.free_qty
env.cr.commit()
