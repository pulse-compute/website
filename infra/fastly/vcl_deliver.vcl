# vcl_deliver
if (req.http.Pulse-Documentation == "1") {
  # Stable same-origin policy with fixed legacy allowances; human activation only.
  if (req.http.Pulse-Documentation-Public-Path ~ {"^/demos/[^?#]+\.html\z"} &&
      req.http.Pulse-Documentation-404 != "1" &&
      (resp.status == 200 || resp.status == 304)) {
    set resp.http.Content-Security-Policy = "default-src 'self'; img-src 'self' data:; script-src 'self' 'wasm-unsafe-eval' 'sha256-6bNGSlEZgxQ/aL5j1UOE2Lvt3F6qO49f8s9Yi3F7EhA=' 'sha256-7eCV4jtsr4t4knb3c4FCRPeu7GGZeOUGE3XvWix0XOQ=' 'sha256-CSpPWJOYvVljJQyslqVnQrwdOV/teYxMHwMA02B/yEw=' 'sha256-GkZBRnvSuhtx/cvzvukVkX2JJZW+DdPlVr7BX8Tefqo=' 'sha256-MvpoqyhMLbRCxN9XsEthJ90QGlehNGoGZjFqrjOED3A=' 'sha256-OT9C0F92uncTbJ6lsi1na+W2/Wj4Nn5G1Bsb+TgJ8QE=' 'sha256-PLPSdnkgqMNgROBbHwP6v+0hA82vJk5TbjX4iYks1bo=' 'sha256-R1UJ1NcA6YkM4eLrAgAcoTETGM1L4SthfFfVkS11UWE=' 'sha256-VWo5Wp4aqSj6nSgMpeAp9cKieaoIfwFUAunAVugI5gA=' 'sha256-VgrgcKBvIM3XpiLJ6fEv1Vy6YHBwlKLkYtFdfBMouTo=' 'sha256-f/zAUE74ucc3JYp4r4QQvkJofoQdkOIhHYK+jeZ6eko=' 'sha256-gh0kswforrwGLTpvae+WRB2Z+DFONEK0OonMF8aoqLQ=' 'sha256-hP48sUywTAXyg22qvpdOC/cYIA8MfPdKEbPC/mvGk4M=' 'sha256-hriEosD7x35ClIWvLMaXSH9A3l1TaQhJjTvHEtmwv9Q=' 'sha256-nVO98WGdJA5yup1/MAdukGqUlS6Psuf7JJFF5ikWqbQ=' 'sha256-ucPfdYc9FPIvbmnn9ECv3eLKYLt8/heMPFQ+hNTn6jY=' 'sha256-wX2yOADeV+NMngflD5uYi3vl50SHC4sfM1EmylVjlX4='; style-src 'self' 'sha256-+lBFqOhPg9kCG8odqI0Kn3aSIhNaGIs8zjsyWGuywwc=' 'sha256-3QMGnNPi5RH/daGc4CPBgMZ9t7ZdFb4GQBQjmqnBSnc='; style-src-attr 'unsafe-inline'; connect-src 'self'; font-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; object-src 'none'";
  } else {
    set resp.http.Content-Security-Policy = "default-src 'self'; img-src 'self' data:; script-src 'self' 'wasm-unsafe-eval' 'sha256-6bNGSlEZgxQ/aL5j1UOE2Lvt3F6qO49f8s9Yi3F7EhA=' 'sha256-7eCV4jtsr4t4knb3c4FCRPeu7GGZeOUGE3XvWix0XOQ=' 'sha256-CSpPWJOYvVljJQyslqVnQrwdOV/teYxMHwMA02B/yEw=' 'sha256-GkZBRnvSuhtx/cvzvukVkX2JJZW+DdPlVr7BX8Tefqo=' 'sha256-MvpoqyhMLbRCxN9XsEthJ90QGlehNGoGZjFqrjOED3A=' 'sha256-OT9C0F92uncTbJ6lsi1na+W2/Wj4Nn5G1Bsb+TgJ8QE=' 'sha256-PLPSdnkgqMNgROBbHwP6v+0hA82vJk5TbjX4iYks1bo=' 'sha256-R1UJ1NcA6YkM4eLrAgAcoTETGM1L4SthfFfVkS11UWE=' 'sha256-VWo5Wp4aqSj6nSgMpeAp9cKieaoIfwFUAunAVugI5gA=' 'sha256-VgrgcKBvIM3XpiLJ6fEv1Vy6YHBwlKLkYtFdfBMouTo=' 'sha256-f/zAUE74ucc3JYp4r4QQvkJofoQdkOIhHYK+jeZ6eko=' 'sha256-gh0kswforrwGLTpvae+WRB2Z+DFONEK0OonMF8aoqLQ=' 'sha256-hP48sUywTAXyg22qvpdOC/cYIA8MfPdKEbPC/mvGk4M=' 'sha256-hriEosD7x35ClIWvLMaXSH9A3l1TaQhJjTvHEtmwv9Q=' 'sha256-nVO98WGdJA5yup1/MAdukGqUlS6Psuf7JJFF5ikWqbQ=' 'sha256-ucPfdYc9FPIvbmnn9ECv3eLKYLt8/heMPFQ+hNTn6jY=' 'sha256-wX2yOADeV+NMngflD5uYi3vl50SHC4sfM1EmylVjlX4='; style-src 'self' 'sha256-+lBFqOhPg9kCG8odqI0Kn3aSIhNaGIs8zjsyWGuywwc=' 'sha256-3QMGnNPi5RH/daGc4CPBgMZ9t7ZdFb4GQBQjmqnBSnc='; style-src-attr 'unsafe-inline'; connect-src 'self'; font-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'";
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
