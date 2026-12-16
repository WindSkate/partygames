#!/bin/sh
# Generates the S3 identity config from environment variables, then starts an
# all-in-one SeaweedFS server (master + volume + filer + S3 gateway).
set -eu

cat > /tmp/s3.json <<JSON
{
  "identities": [
    {
      "name": "freepotato",
      "credentials": [{ "accessKey": "${S3_ACCESS_KEY}", "secretKey": "${S3_SECRET_KEY}" }],
      "actions": ["Admin", "Read", "List", "Tagging", "Write"]
    }
  ]
}
JSON

exec weed server \
  -dir=/data \
  -master.volumeSizeLimitMB=1024 \
  -volume.max=0 \
  -s3 \
  -s3.port=8333 \
  -s3.config=/tmp/s3.json
