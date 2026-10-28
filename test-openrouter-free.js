// Quick OpenRouter Free Model Verification Script
// Run: node test-openrouter-free.js <YOUR_OPENROUTER_API_KEY>

const apiKey = process.argv[2] || process.env.OPENROUTER_API_KEY;

if (!apiKey) {
    console.log(`
============================================================
 [HyperAgent] OpenRouter Free Engine Validator
============================================================
Usage:
  node test-openrouter-free.js <API_KEY>

Tip:
  Get your free API key at: https://openrouter.ai/keys
  (Takes 10 seconds, no credit card required)
============================================================
`);
    process.exit(0);
}

async function verify() {
    console.log('Testing OpenRouter connection with model: openrouter/free ...');
    try {
        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'HTTP-Referer': 'https://github.com/hyperagent/ide',
                'X-Title': 'HyperAgent Studio'
            },
            body: JSON.stringify({
                model: 'openrouter/free',
                messages: [
                    { role: 'user', content: 'Respond with "HyperAgent Free Engine Ready!" in Korean and English.' }
                ]
            })
        });

        if (!res.ok) {
            console.error('Error status:', res.status, await res.text());
            return;
        }

        const data = await res.json();
        console.log('\n[SUCCESS] Response received:');
        console.log(data.choices[0].message.content);
        console.log('\nModel used:', data.model);
    } catch (e) {
        console.error('Failed:', e.message);
    }
}

verify();
