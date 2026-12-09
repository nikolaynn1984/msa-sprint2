package main

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
)

func main() {
	version := os.Getenv("VERSION")
	if version == "" {
		version = "v1"
	}
	enableFeatureX := os.Getenv("ENABLE_FEATURE_X") == "true"

	http.HandleFunc("/ping", func(w http.ResponseWriter, r *http.Request) {
		feature := enableFeatureX || r.Header.Get("X-Feature-Enabled") == "true"
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]any{
			"pong":           true,
			"version":        version,
			"featureEnabled": feature,
		})
	})

	http.HandleFunc("/ready", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Version", version)
		fmt.Fprint(w, "ready")
	})

	http.HandleFunc("/feature", func(w http.ResponseWriter, r *http.Request) {
		if enableFeatureX || r.Header.Get("X-Feature-Enabled") == "true" {
			w.Header().Set("X-Version", version)
			fmt.Fprint(w, "Feature X is enabled!")
			return
		}
		w.WriteHeader(http.StatusNotFound)
		fmt.Fprint(w, "Feature X is disabled")
	})

	log.Println("Server running on :8080")
	log.Fatal(http.ListenAndServe(":8080", nil))
}
