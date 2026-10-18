# vcl_error
if (obj.status == 752) {
  set obj.status = 308;
  set obj.response = "Permanent Redirect";
  set obj.http.Location = req.http.Pulse-Documentation-Public-Path "/";
  synthetic {""};
  return(deliver);
}
if (obj.status == 753) {
  set obj.status = 308;
  set obj.response = "Permanent Redirect";
  set obj.http.Location = req.http.Pulse-Documentation-Redirect;
  synthetic {""};
  return(deliver);
}
if (obj.status == 405) {
  set obj.http.Allow = "GET, HEAD";
  synthetic {"Method Not Allowed"};
  return(deliver);
}
