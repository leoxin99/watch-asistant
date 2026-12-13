FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN --mount=type=secret,id=build_ca,target=/tmp/build-ca.pem if [ -f /tmp/build-ca.pem ]; then export PIP_CERT=/tmp/build-ca.pem; fi; pip install --no-cache-dir -r requirements.txt && useradd -u 10001 -m watch && install -d -m 700 -o watch /data
COPY --chown=watch:watch *.py weekly.html ./
COPY --chown=watch:watch fjord/ ./fjord/
USER watch
ENV WATCH_DIR=/data WATCH_BIND=0.0.0.0 PYTHONDONTWRITEBYTECODE=1
ENTRYPOINT ["python", "watch.py"]
CMD ["serve"]
