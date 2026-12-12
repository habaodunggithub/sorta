# The page talks to the app through a message bridge: keep Sorta's own classes whole
# and let R8 shrink only the libraries.
-keep class app.sorta.mobile.** { *; }
