import os

PROJECT_ID = os.getenv("GOOGLE_CLOUD_PROJECT", "daniel-472603")
SPANNER_INSTANCE_ID = os.getenv("SPANNER_INSTANCE_ID", "danielspanner")
SPANNER_DATABASE_ID = os.getenv("SPANNER_DATABASE_ID", "multiagent")
GOOGLE_CLOUD_LOCATION = os.getenv("GOOGLE_CLOUD_LOCATION", "us-central1")
GCLOUD_CMD = os.getenv("GCLOUD_CMD", "gcloud")

WAREHOUSE_ALIASES = {
    "上海": "WH-SHA-01",
    "华东": "WH-SHA-01",
    "华北": "WH-SHA-01",
    "shanghai": "WH-SHA-01",
    "广州": "WH-CAN-01",
    "华南": "WH-CAN-01",
    "guangzhou": "WH-CAN-01",
    "成都": "WH-CTU-01",
    "华中": "WH-CTU-01",
    "西北": "WH-CTU-01",
    "西南": "WH-CTU-01",
    "chengdu": "WH-CTU-01",
}

SKU_ALIASES = {
    "除湿机": "SKU-DEHUM-X9",
    "dehumidifier": "SKU-DEHUM-X9",
    "加湿器": "SKU-HUMID-H1",
    "加湿机": "SKU-HUMID-H1",
    "humidifier": "SKU-HUMID-H1",
    "帐篷": "SKU-TENT-M2",
    "露营帐篷": "SKU-TENT-M2",
    "tent": "SKU-TENT-M2",
}
