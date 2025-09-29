---
'@writersblock/api': patch
---

Improve bulk prompt safeguards by rejecting non-integer batch parameters and cartesian batches that exceed the server limit before prompt generation.
