#pragma once

#include <Arduino.h>

// Filled in at build time by scripts/embed_web.py (src/generated/ota_assets.cpp).

struct OtaAsset
{
  const char *url;  // "/index.html", "/ota/update.js"
  const char *mime;
  const uint8_t *data;
  size_t size;
  bool gzipped;
};

extern const OtaAsset otaAssets[];
extern const size_t otaAssetCount;

extern const char *const otaFirmwareVersion; // "0.2.4" from a release, "dev" locally
extern const char *const otaProjectName;
extern const char *const otaBuildCommit;
extern const char *const otaBuildBranch;
extern const char *const otaContentHash; // changes whenever any embedded file does
