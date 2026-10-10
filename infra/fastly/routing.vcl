# Review-only template: split recv/error blocks. Replace OBJECT_PREFIX and the
# backend symbol in a human-reviewed service version. Sign the rewritten URL
# with the existing Fastly Object Storage origin-signing mechanism.
# vcl_recv
if (req.restarts == 0) {
  unset req.http.Pulse-Website-404;
  set req.http.Pulse-Public-Path = req.url.path;
}
set req.backend = F_pulse_documentation_storage;
if (req.http.Pulse-Website-404 == "1" && req.restarts > 0) {
  return(lookup);
}
if (req.method != "GET" && req.method != "HEAD") {
  error 405 "Method Not Allowed";
}
if (req.url.path !~ "/$" && req.url.path !~ "\\.[A-Za-z0-9]{1,12}$") {
  error 752 "Pulse directory redirect";
}
unset req.http.Cookie;
set req.url = querystring.remove(req.url);
if (req.url.path ~ "/$") {
  set req.url = req.url.path "index.html";
}
set req.url = "/OBJECT_PREFIX" req.url;
return(lookup);
# vcl_error
if (obj.status == 752) {
  set obj.status = 308;
  set obj.response = "Permanent Redirect";
  set obj.http.Location = req.http.Pulse-Public-Path "/";
  synthetic {""};
  return(deliver);
}
if (obj.status == 405) {
  set obj.http.Allow = "GET, HEAD";
  synthetic {"Method Not Allowed"};
  return(deliver);
}
