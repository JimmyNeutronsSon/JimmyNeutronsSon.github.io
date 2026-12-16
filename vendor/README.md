Browser files for the proxy, served at /scram/, /libcurl/ and /baremux/.

They are committed because two different scramjet builds are both published as
"2.0.0-alpha": the GitHub release (build 6e85a22, uses bare-mux, what our code
targets) and the npm one (build 8a2ced3, uses epoxy and fails with "Invalid URL
scheme: None"). Which one gets installed depends on the package manager.

- scram: scramjet 2.0.0-alpha, build 6e85a22, from
  https://github.com/MercuryWorkshop/scramjet
- libcurl: @mercuryworkshop/libcurl-transport 1.5.2
- baremux: @mercuryworkshop/bare-mux 2.1.8
