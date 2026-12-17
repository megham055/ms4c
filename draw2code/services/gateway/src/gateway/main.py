from fastapi import FastAPI

app = FastAPI(title="Draw2Code Gateway")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
