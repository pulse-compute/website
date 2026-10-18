# Pulse documentation root router
# Placement: vcl_recv, before the default backend selection.
#
# This checked-in snippet is a reviewed template. Replace the backend symbol
# and activate it through a human-reviewed Fastly service version. This snippet
# assumes the Fastly service/domain is dedicated to documentation.

set req.backend = F_bucket;

# Do not trust internal routing headers supplied by a client. Preserve them on
# shield visits and restarts, where they carry state from the first edge pass.
if (fastly.ff.visits_this_service == 0 && req.restarts == 0) {
  unset req.http.Pulse-Documentation;
  unset req.http.Pulse-Documentation-404;
  unset req.http.Pulse-Documentation-Public-Path;
  unset req.http.Pulse-Documentation-Redirect;
}
set req.http.Pulse-Documentation = "1";

if (req.method != "GET" && req.method != "HEAD") {
  error 405 "Method Not Allowed";
}

# Client-facing canonicalization must run only once. Fastly executes vcl_recv
# again at a shield and after a restart; at those points /pulse is already the
# private Object Storage prefix and must not be redirected back to the client.
if (fastly.ff.visits_this_service == 0 && req.restarts == 0) {
  set req.http.Pulse-Documentation-Public-Path = req.url.path;

  # /pulse is now an internal storage prefix, not part of the public URL.
  if (req.url.path == "/pulse") {
    set req.http.Pulse-Documentation-Redirect = "/";
    error 753 "Pulse documentation legacy path redirect";
  }
  if (req.url.path ~ "^/pulse/") {
    set req.http.Pulse-Documentation-Redirect = regsub(req.url, "^/pulse", "");
    error 753 "Pulse documentation legacy path redirect";
  }

  # Keep one canonical public URL for directory routes. Use a VCL long string
  # so the regex engine receives the single backslash required to escape ".".
  if (req.url.path !~ "/$" &&
      req.url.path !~ {"\.[A-Za-z0-9]{1,12}\z"}) {
    error 752 "Pulse documentation directory redirect";
  }
}

# The generated site stores directory pages as */index.html. Translate the
# public root into the existing /pulse Object Storage prefix; origin-signing.vcl
# adds the bucket name after this routing step. The prefix guard makes the
# translation idempotent across clustering, shielding, and restarts.
unset req.http.Cookie;
set req.url = querystring.remove(req.url);
if (req.url.path !~ "^/pulse(?:/|$)") {
  if (req.url.path == "/") {
    set req.url = "/pulse/index.html";
  } else {
    if (req.url.path ~ "/$") {
      set req.url = "/pulse" req.url.path "index.html";
    } else {
      set req.url = "/pulse" req.url.path;
    }
  }
}
