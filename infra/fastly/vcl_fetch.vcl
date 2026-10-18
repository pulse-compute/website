# vcl_fetch
if (req.http.Pulse-Documentation == "1") {
  if (beresp.status == 404) {
    # Restart once against the generated branded 404 object. The marker keeps
    # the second miss from looping. vcl_error then preserves the public 404.
    if (!req.http.Pulse-Documentation-404) {
      set req.http.Pulse-Documentation-404 = "1";
      set req.url = "/404.html";
      return(restart);
    }
  }

  if (req.url.path ~ {"^/pulse/(?:v[0-9]+\.[0-9]+\.[0-9]+/|deployments/v[0-9]+\.[0-9]+\.[0-9]+\.json\z)"}) {
    set beresp.http.Cache-Control = "public, max-age=31536000, immutable";
    set beresp.ttl = 365d;
  } else {
    set beresp.http.Cache-Control = "public, max-age=60, stale-while-revalidate=300";
    set beresp.ttl = 60s;
    set beresp.stale_while_revalidate = 300s;
  }

  unset beresp.http.x-amz-id-2;
  unset beresp.http.x-amz-request-id;
  unset beresp.http.x-amz-version-id;
  unset beresp.http.Server;
} # Keep this closing brace in the vcl_fetch snippet.
