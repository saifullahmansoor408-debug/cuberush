# Keep WebView JS bridge safe
-keepattributes *Annotation*

# Keep Android Credential Manager & Google Sign-In classes
-keep class androidx.credentials.** { *; }
-keep class com.google.android.libraries.identity.googleid.** { *; }
