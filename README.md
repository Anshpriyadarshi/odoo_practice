# RepairFlow on Odoo 19 Community

This branch packages the phone repair demo as a Docker web service for Render. It uses a dedicated Neon database. The public entry point is /repairflow. Staff use /odoo and customers use /my/repairs.

## Configuration

Set DATABASE_URL to a direct Neon Postgres connection. Render supplies PORT and RENDER_EXTERNAL_URL. Keep each generated password in the Render environment only.

| Account | Initial password variable |
| --- | --- |
| admin | RF_ADMIN_PASSWORD |
| manager@example.test | RF_MANAGER_PASSWORD |
| dev@example.test | RF_DEV_PASSWORD |
| isha@example.test | RF_ISHA_PASSWORD |
| aarav@example.test | RF_AARAV_PASSWORD |
| priya@example.test | RF_PRIYA_PASSWORD |

Start with an empty database. The initial setup configures the Odoo homepage, enables customer sign-up and creates fictional demo records, including two sample posted invoices. Do not connect the demo to an operational accounting database. Odoo stores binary attachments in PostgreSQL. Sessions can expire on a restart. The startup script checks for a completed setup before loading demo data. To change a password after installation, use Odoo.

## Availability

Set RF_HEARTBEAT to 1 to enable the bot in the web container. It makes a public HTTPS request every 600 seconds to /repairflow/static/pulse.txt and checks the response. It retries after 60 seconds if a request fails. Look for RepairFlow heartbeat in the service logs. Set RF_HEARTBEAT to 0 and restart to disable it. Render also checks this static path for readiness.

The bot runs only while Render runs the container. Free instance hours are shared across the workspace. A suspension, quota limit, network interruption or service restart can interrupt the schedule. Use demo data only.
