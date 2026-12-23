{
    "name": "RepairFlow",
    "summary": "Phone repair booking, approval and native inventory allocation",
    "version": "19.0.1.0.0",
    "author": "RepairFlow",
    "license": "LGPL-3",
    "category": "Services",
    "depends": ["website", "portal", "repair", "stock", "account", "mail"],
    "external_dependencies": {"python": ["qrcode"]},
    "data": [
        "security/groups.xml",
        "security/ir.model.access.csv",
        "data/setup.xml",
        "views/backend.xml",
        "views/site.xml",
        "views/report.xml",
    ],
    "assets": {
        "web.assets_frontend": [
            "repairflow/static/src/site.scss",
            "repairflow/static/src/site.js",
        ]
    },
    "application": True,
    "installable": True,
}
