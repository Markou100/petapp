                                                                                                                                                                
                                                                                                                                                                                          
  1. Get a Google Maps API Key:                                                                                                                                                           
    - Go to https://console.cloud.google.com                                                                                                                                              
    - Create a project (or use existing)                                                                                                                                                  
    - Enable Maps SDK for Android and Maps SDK for iOS                                                                                                                                    
    - Create an API key and restrict it to your app's package name                                                                                                                        
  2. Add your API key:                                                                                                                                                                    
    - Android: Replace YOUR_GOOGLE_MAPS_API_KEY_HERE in android/app/src/main/AndroidManifest.xml                                                                                          
    - iOS: Replace YOUR_GOOGLE_MAPS_API_KEY_HERE in ios/Runner/AppDelegate.swift                                                                                                          
  3. For iOS, run:                                                                                                                                                                        
  cd ios && pod install && cd ..                                                                                                                                                          
                                                                                                                                                                                          
  The map will show a gray screen until valid API keys are configured.                                                                                                                    
                                                                              