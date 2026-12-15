FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && mkdir data && chown 10001 data
COPY server.py index.html app.js itinerary.js sw.js manifest.webmanifest icon.png ./
USER 10001
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8000"]
