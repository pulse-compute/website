# Review-only template; split fetch/deliver blocks. Substitute OBJECT_PREFIX and
# the reviewed cdn-plan.mjs output; never activate from CI.
# vcl_fetch
if (beresp.status == 404 && !req.http.Pulse-Website-404) {
  set req.http.Pulse-Website-404 = "1";
  set req.url = "/OBJECT_PREFIX/404.html";
  return(restart);
}
# Preserve origin response metadata, especially prerelease exact-version trees.
# Use its immutable policy for both v<version>/ and hashed _astro/demo objects.
if (beresp.http.Cache-Control ~ "immutable") {
  set beresp.ttl = 365d;
} else {
  set beresp.ttl = 60s;
  set beresp.stale_while_revalidate = 300s;
}
unset beresp.http.x-amz-id-2;
unset beresp.http.x-amz-request-id;
unset beresp.http.x-amz-version-id;
unset beresp.http.Server;
# vcl_deliver: union of independent landing/docs and rollback candidates.
if (req.http.Pulse-Public-Path ~ "^/demos/[^/]+-[a-f0-9]{12}\\.html$") {
  set resp.http.Content-Security-Policy = "REVIEWED_DEMO_CSP";
} else {
  set resp.http.Content-Security-Policy = "REVIEWED_ROOT_CSP";
}
set resp.http.Referrer-Policy = "strict-origin-when-cross-origin";
set resp.http.X-Content-Type-Options = "nosniff";
set resp.http.Permissions-Policy = "camera=(), microphone=(), geolocation=(), payment=(), usb=()";
set resp.http.Strict-Transport-Security = "max-age=31536000";
if (req.http.Pulse-Website-404 == "1") {
  set resp.status = 404;
  set resp.response = "Not Found";
  set resp.http.Cache-Control = "public, max-age=60";
}
