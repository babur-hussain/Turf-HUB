#!/usr/bin/env bash
set -e

echo "Checking if replica set rs0 is initiated on mongo:27017..."
until mongosh --host mongo:27017 --eval "db.adminCommand('ping')" --quiet > /dev/null 2>&1; do
  echo "Waiting for MongoDB to be responsive..."
  sleep 2
done

IS_INITIATED=$(mongosh --host mongo:27017 --eval "try { rs.status().ok } catch(e) { 0 }" --quiet)

if [ "$IS_INITIATED" != "1" ]; then
  echo "Initiating replica set rs0..."
  mongosh --host mongo:27017 --eval 'rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "mongo:27017" }] })'
  echo "Replica set rs0 initiated."
else
  echo "Replica set rs0 is already initiated."
fi

echo "MongoDB replica set initialization complete."
