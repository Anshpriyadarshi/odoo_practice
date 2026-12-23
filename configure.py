"""Read on standard input by the Odoo shell. Only provision once."""
import os
from pathlib import Path

params = env["ir.config_parameter"].sudo()
base = os.environ["RENDER_EXTERNAL_URL"].rstrip("/")
first = params.get_param("repairflow.setup") != "1"
if first:
    if env["rf.job"].search_count([]):
        raise RuntimeError("Expected a new dedicated RepairFlow database")
    env.ref("base.user_admin").write({"password":os.environ["RF_ADMIN_PASSWORD"]})
    params.set_param("ir_attachment.location", "db")
    env["ir.attachment"].force_storage()
    env.ref("base.INR").active=True
    env.company.currency_id=env.ref("base.INR")
    env.company.name="RepairFlow"
    params.set_param("auth_signup.invitation_scope", "b2c")
    env["website"].search([],limit=1).write({"homepage_url":"/repairflow", "name":"RepairFlow"})
# The website invitation scope takes precedence over the global setting.
if params.get_param("repairflow.portal_configured") != "1":
    env["website"].search([("homepage_url", "=", "/repairflow")], limit=1).write({
        "auth_signup_uninvited": "b2c"
    })
    params.set_param("repairflow.portal_configured", "1")
params.set_param("web.base.url", base)
params.set_param("web.base.url.freeze", "True")
if first:
    params.set_param("repairflow.setup", "1")
    os.environ["RF_DEMO_DB"] = env.cr.dbname
    path = Path("addons/repairflow/tools/demo.py")
    exec(compile(path.read_bytes(), str(path), "exec"), {"env":env})
# Refresh only the module's website templates on existing installations.
if params.get_param("repairflow.web_revision") != "ember-cinema-2":
    if not first:
        from odoo.tools import convert_file
        convert_file(env, "repairflow", "views/site.xml", {}, mode="update")
    params.set_param("repairflow.web_revision", "ember-cinema-2")
env.cr.commit()
print("RepairFlow configuration ready")
