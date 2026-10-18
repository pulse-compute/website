# vcl_deliver
if (req.http.Pulse-Documentation == "1") {
  # BLOCKED: replace both placeholders from reviewed retained artifact policies.
  # This proposal is not activation-ready. See README.md in this directory.
  if (req.http.Pulse-Documentation-Public-Path == "/demos/arc-report-769a1e5d7f92.html" &&
      req.http.Pulse-Documentation-404 != "1" &&
      (resp.status == 200 || resp.status == 304)) {
    set resp.http.Content-Security-Policy = "REVIEWED_DEMO_CSP";
  } else {
    set resp.http.Content-Security-Policy = "REVIEWED_ROOT_CSP";
  }
  set resp.http.Referrer-Policy = "strict-origin-when-cross-origin";
  set resp.http.X-Content-Type-Options = "nosniff";
  set resp.http.Permissions-Policy = "camera=(), microphone=(), geolocation=(), payment=(), usb=()";
  set resp.http.Strict-Transport-Security = "max-age=31536000";

  if (req.http.Pulse-Documentation-404 == "1") {
    set resp.status = 404;
    set resp.response = "Not Found";
    set resp.http.Cache-Control = "public, max-age=60";
  }
}
