# RentalCar rate predictor - scikit-learn model trained on a public car-rental dataset.
# Serve:  uvicorn app:app            Train:  python train.py  (needs dataset/car-rental-dataset.csv mounted)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app
COPY requirements.txt .
RUN pip install --timeout 180 --retries 10 --only-binary=:all: -r requirements.txt

COPY *.py ./
COPY model ./model

RUN useradd --create-home --uid 10001 rc && chown -R rc /app
USER rc

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4).status == 200 else 1)"

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
