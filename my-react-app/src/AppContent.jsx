import { useState } from "react";
import { GoogleLogin } from "@react-oauth/google";
import CardCheckoutForm from "./CardCheckoutForm.jsx";

export default function AppContent() {
  const [googleCredential, setGoogleCredential] = useState(null);

  return (
    <div>
      <h2>1. Sign in with Google</h2>
      <GoogleLogin
        onSuccess={(credentialResponse) => {
          setGoogleCredential(credentialResponse.credential);
        }}
        onError={() => console.log("Google Login Failed")}
      />

      {googleCredential && (
        <div>
          <h2>2. Pay with Card</h2>
          <CardCheckoutForm userToken={googleCredential} />
        </div>
      )}
    </div>
  );
}