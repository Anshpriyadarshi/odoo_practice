FROM odoo:19.0
USER odoo
WORKDIR /opt/repairflow
COPY --chown=odoo:odoo addons/ /opt/repairflow/addons/
COPY --chown=odoo:odoo launch.py configure.py heartbeat.py /opt/repairflow/
ENV PYTHONUNBUFFERED=1 MALLOC_ARENA_MAX=2
ENTRYPOINT ["python3", "/opt/repairflow/launch.py"]
CMD []
