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
        "repairflow.assets": [
            "repairflow/static/src/site.scss",
        ]
    },
    "application": True,
    "installable": True,
}
