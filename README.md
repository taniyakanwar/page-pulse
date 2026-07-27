# Page Pulse

A lightweight web application that audits any public webpage and generates a report with key SEO, accessibility, usability, and performance metrics.

This project was built as part of the **Digital Heroes Software Development (SDE) Internship Qualification Task**.

---

## Features

* Audit any public HTTP/HTTPS website
* Measure HTTP status and response time
* Extract page title
* Extract meta description
* Count H1 headings
* Detect images missing `alt` attributes
* Calculate approximate visible word count
* Detect canonical URL, robots meta tag, language, viewport, and charset
* Check for robots.txt and sitemap.xml
* Analyze internal and external links
* Generate an overall SEO score and recommendations
* Handle invalid URLs, DNS failures, private IPs, timeouts, oversized responses, and non-HTML content gracefully

---

## Tech Stack

### Backend

* Node.js (v20+)
* Native `node:http`
* Native `fetch`
* `node:dns/promises`
* `node:net`

### Frontend

* HTML5
* CSS3
* Vanilla JavaScript (ES Modules)

### Testing

* `node:test`
* `node:assert/strict`

No external runtime dependencies are used.

---

## Project Structure

```text
page-pulse/
├── src/
│   ├── server.js
│   ├── audit.js
│   └── test/
│       └── audit.test.js
├── public/
│   ├── index.html
│   ├── app.js
│   ├── styles.css
│   └── favicon.svg
├── package.json
├── README.md
└── .gitignore
```

---

## Installation

Clone the repository.

```bash
git clone <repository-url>
```

Move into the project directory.

```bash
cd page-pulse
```

Install dependencies.

```bash
npm install
```

Start the application.

```bash
npm start
```

The application will be available at:

```text
http://localhost:3000
```

For development mode:

```bash
npm run dev
```

---

## API Contract

### Endpoint

```http
POST /api/audit
```

### Request Body

```json
{
  "url": "https://example.com"
}
```

### Successful Response

```json
{
  "report": {
    "httpStatus": 200,
    "responseTimeMs": 185,
    "title": "Example Domain",
    "metaDescription": "Example description",
    "h1Count": 1,
    "imagesMissingAlt": 2,
    "wordCount": 534
  }
}
```

### Error Response

```json
{
  "error": {
    "code": "INVALID_URL",
    "message": "Please provide a valid URL."
  }
}
```

Common error codes include:

* `INVALID_URL`
* `INVALID_HOST`
* `UNSUPPORTED_PROTOCOL`
* `DNS_LOOKUP_FAILED`
* `PRIVATE_HOST`
* `TIMEOUT`
* `FETCH_FAILED`
* `NON_HTML_RESPONSE`
* `RESPONSE_TOO_LARGE`

---

## Running Tests

Run all unit tests using:

```bash
npm test
```

The test suite validates the core parsing logic, including:

* Valid HTML parsing (happy path)
* Missing page title
* Missing meta description
* Multiple H1 headings
* Image accessibility (`alt` attributes)
* Empty HTML input
* URL normalization
* Invalid URL validation
* Unsupported protocol handling

---

## Design Decisions

### 1. Zero External Dependencies

I intentionally built the application using only Node.js built-in modules instead of frameworks such as Express or libraries like Axios and Cheerio.

**Reasoning**

* Smaller project footprint
* Faster startup
* No dependency vulnerabilities
* Demonstrates understanding of the native Node.js APIs

---

### 2. Separation of Responsibilities

The application separates the HTTP server (`server.js`) from the auditing and parsing logic (`audit.js`).

**Reasoning**

* Easier maintenance
* Better code organization
* Parsing logic can be tested independently
* Simpler future enhancements

---

### 3. Defensive Input Validation

The application validates URLs before making network requests and performs DNS resolution to reject invalid or private network hosts.

**Reasoning**

* Prevents unnecessary requests
* Improves security
* Produces meaningful error messages instead of unexpected crashes
* Makes the API more predictable for clients

---

## Error Handling

The application is designed to fail gracefully.

It handles:

* Invalid URLs
* Unsupported protocols
* DNS lookup failures
* Private IP addresses
* Network failures
* Request timeouts
* Oversized responses
* Non-HTML responses
* Invalid JSON requests

All errors return structured JSON responses without exposing internal implementation details.

---

## Future Improvements

Given additional development time, I would:

* Replace the lightweight HTML parsing approach with a standards-compliant HTML parser for improved handling of malformed documents.
* Add caching to avoid repeatedly auditing the same URLs.
* Expand accessibility checks (form labels, heading hierarchy, ARIA attributes).
* Add integration tests for the HTTP API.
* Containerize the application using Docker and configure a CI pipeline to run tests automatically.

---

## Live Demo

**Application:** `<https://page-pulse-ac35.onrender.com>`

---

## Repository

**GitHub:** `<https://github.com/taniyakanwar/page-pulse>`

---

## Credit

Built for **Digital Heroes Training Task**.

Footer credit included in the deployed application as required.
