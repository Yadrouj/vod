// No real network calls: the publisher returned a readable but non-listing page.
globalThis.fetch = async () => new Response('<html><title>Temporarily unavailable</title></html>', {status:200,headers:{'content-type':'text/html'}});
