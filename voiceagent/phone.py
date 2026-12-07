import os
import sys
import requests
import json
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env"))

def format_phone_number(num: str) -> str:
    """Formats phone number to E.164 standard (+1XXXXXXXXXX)."""
    if not num:
        return "+16462625452"
    cleaned = "".join(c for c in num if c.isdigit() or c == "+")
    if not cleaned.startswith("+"):
        digits = "".join(c for c in cleaned if c.isdigit())
        if len(digits) == 10:
            return f"+1{digits}"
        elif len(digits) == 11 and digits.startswith("1"):
            return f"+{digits}"
        return f"+1{digits}"
    return cleaned

# Read API Key from environment
VAPI_API_KEY = os.getenv("VAPI_API_KEY", "")
DEFAULT_ASSISTANT_ID = os.getenv("VAPI_ASSISTANT_ID", "7d7dee27-f308-42a5-873d-ed10230eff8a")

def trigger_outbound_call(
    phone_number,
    lead_name=None,
    company=None,
    email_context=None,
    scheduled_time=None,
    ticker=None,
    lead_company=None,
    lead_role=None,
    custom_questions=None,
):
    phone_number = format_phone_number(phone_number)
    url = "https://api.vapi.ai/call/phone"
    headers = {
        "Authorization": f"Bearer {VAPI_API_KEY}",
        "Content-Type": "application/json"
    }

    # Debugging: Show exactly what lead_name we are received from Lindy
    print(f"🔍 DEBUG: Received lead_name from trigger source: '{lead_name}'")

    # Defensive Coding: Default lead_name to "there" only if empty/missing
    name_to_use = lead_name if lead_name and lead_name.strip() else "there"
    company_name = company if company and company.strip() else "Target Company"
    if company_name.upper() == "FLY":
        company_name = "Firefly Aerospace"
    ticker_sym = (ticker or company_name).strip()

    context = email_context if email_context else "our academic investment research outreach"

    # Try importing dynamic prompt generator from lead_generator if available
    try:
        sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        from lead_generator import get_vapi_interview_prompt
        system_prompt = get_vapi_interview_prompt(
            ticker=ticker_sym,
            company_name=company_name,
            lead_name=name_to_use,
            lead_company=lead_company or "industry partner",
            lead_role=lead_role or "specialist",
            custom_questions=custom_questions,
        )
    except Exception:
        system_prompt = f"""Identity: You are Mayank Hinduja, a student at NYU Stern doing academic equity research. Don't be overly formal. Speak naturally, quickly, and get to the point.
Context: You are calling {name_to_use} regarding your investment diligence research on {company_name}. You are following up on your outreach: {context}.

MANDATORY QUESTIONS TO ASK:
1. "What are the primary operational or scaling bottlenecks at {company_name} right now?"
2. "From your industry vantage point, can {company_name} hit their targets without major execution slips?"
3. "Are there any supply chain, customer churn, or internal risks that investors are overlooking?"

Guidelines:
- Stay humble, energetic, and curious.
- If they ask why you're calling, mention: "I'm a student at NYU Stern doing academic equity research on {company_name}."
- DO NOT say acronym letters. Say the full company name: {company_name}.
- STRICTLY FORBIDDEN: Do not summarize the user's answer before asking the next question.
- DIRECT TRANSITIONS: Once the user answers, just say "Got it, that makes a lot of sense" and move immediately to the next question.
- Thank them warmly for helping an NYU student researcher before saying goodbye."""

    # Construct the assistant object (REVISED STRUCTURE with Elite settings)
    data = {
        "assistantId": DEFAULT_ASSISTANT_ID,
        "assistantOverrides": {
            "model": {
                "provider": "openai",
                "model": "gpt-4o",
                "temperature": 0.7,
                "messages": [
                    {
                        "role": "system",
                        "content": system_prompt
                    }
                ]
            },
            "transcriber": {
                "provider": "deepgram"
            },
            "firstMessageMode": "assistant-waits-for-user",
            "startSpeakingPlan": {
                "waitSeconds": 1.2
            },
            "firstMessage": f"Hi {name_to_use}, this is Mayank calling from NYU Stern."
        },
        "phoneNumberId": os.getenv("VAPI_PHONE_NUMBER_ID", "b6e10b30-c189-46ca-9a48-116c43c930c2"), 
        "customer": {
            "number": phone_number
        }
    }
    
    # Timing logic
    if scheduled_time:
        data["schedulePlan"] = {
            "earliestAt": scheduled_time
        }
    
    # DEBUG: Print exact payload for verification
    print("--- VAPI ELITE PAYLOAD DEBUG ---")
    print(json.dumps(data, indent=2))
    print("---------------------------------------------")
    
    response = requests.post(url, headers=headers, json=data)
    if response.status_code == 201:
        type_str = "scheduled" if scheduled_time else "started"
        print(f"📞 Outbound call {type_str} to {phone_number}")
        return response.json()
    else:
        print(f"❌ Failed: {response.text}")
        return None

if __name__ == "__main__":
    # Internal test only
    # trigger_outbound_call("+16462625452", lead_name="John", company="Vertex Digital")
    pass