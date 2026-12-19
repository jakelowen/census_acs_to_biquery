#!/bin/bash

# inspiration from https://statsbot.co/blog/postgres-to-bigquery-etl/
# && https://www.manniwood.com/postgresql_and_bash_stuff/index.html

set -uo pipefail

PROJECT="kansasvotingdata"
JOBS="${JOBS:-6}"        # number of views uploaded in parallel
DATADIR="data"

function upload_view {
  schema=$1
  viewname=$2
  local csvgz="$DATADIR/$schema-$viewname.csv.gz"
  echo "Uploading $schema.$viewname..."

  # Stream straight from Postgres through gzip — no intermediate uncompressed CSV on disk.
  if ! psql -U postgres -c "\\copy (SELECT * FROM $schema.$viewname) TO STDOUT WITH CSV HEADER" | gzip > "$csvgz"; then
    echo "  !! export failed for $schema.$viewname, skipping" >&2
    rm -f "$csvgz"
    return 1
  fi

  if ! bq load --allow_quoted_newlines --project_id="$PROJECT" --replace=true \
        --source_format=CSV --autodetect --max_bad_records 100 --skip_leading_rows=1 \
        "$schema.$viewname" "$csvgz"; then
    echo "  !! bq load failed for $schema.$viewname" >&2
    rm -f "$csvgz"
    return 1
  fi
  rm -f "$csvgz"
}
export -f upload_view
export DATADIR PROJECT

function upload_views {
  schema=$1
  echo "listing views in schema $schema..."
  mkdir -p "$DATADIR"

  # Check if BigQuery dataset exists, create if it doesn't
  if ! bq show --project_id="$PROJECT" "$schema" >/dev/null 2>&1; then
    echo "Creating BigQuery dataset $schema..."
    bq --project_id="$PROJECT" mk --dataset "$schema"
  fi

  # List target views (skip margin-of-error *_moe views) and upload up to $JOBS at a time.
  psql \
    -U postgres \
    --pset footer \
    -t \
    -q \
    -c "SELECT viewname FROM pg_views WHERE schemaname = '$schema' AND viewname NOT ILIKE '%_moe';" \
    | tr -d ' ' \
    | grep -v '^$' \
    | xargs -P "$JOBS" -I {} bash -c 'upload_view "$0" "$1"' "$schema" {}
}

upload_views 'acs2024_5yr'
# upload_view acs2024_5yr geoheader   # geoheader is a TABLE, load separately with geoheaderSchema.json
