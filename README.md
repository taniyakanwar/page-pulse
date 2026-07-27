# Page Pulse

A lightweight web application that audits any public webpage and generates a report with key SEO, accessibility, usability, and performance metrics.

This project was built as part of the **Digital Heroes Software Development (SDE) Internship Qualification Task**.

---

## Live Demo

**Application:** https://page-pulse-ac35.onrender.com

## Repository

**GitHub:** https://github.com/taniyakanwar/page-pulse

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
* Check for `robots.txt` and `sitemap.xml`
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

### Deployment

* Render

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

Clone the repository:

```bash
git clone https://github.com/taniyakanwar/page-pulse.git
```

Move into the project directory:

```bash
cd page-pulse
```

Install dependencies:

```bash
npm install
```

Start the application:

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

## Usage

1. Start the application.

```bash
npm start
```

2. Open your browser and visit:

```text
http://localhost:3000
```

3. Enter any valid URL (for example, `https://example.com`) and click **Audit**.

4. Review the generated report containing SEO, accessibility, and page health metrics.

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

### Common Error Codes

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

Run the complete test suite:

```bash
npm test
```

The tests cover:

* Valid HTML parsing (happy path)
* Missing page title
* Missing meta description
* Multiple H1 headings
* Images missing `alt` attributes
* Empty HTML handling
* URL normalization
* Invalid URL validation
* Unsupported protocol handling

---

## Design Decisions

### 1. Zero External Dependencies

The application is built entirely using Node.js built-in modules instead of frameworks such as Express or libraries like Axios and Cheerio.

**Reasoning**

* Keeps the project lightweight.
* Eliminates third-party runtime dependencies.
* Reduces security and maintenance overhead.
* Demonstrates understanding of native Node.js APIs.

---

### 2. Separation of Responsibilities

The HTTP server (`server.js`) is separated from the auditing and parsing logic (`audit.js`).

**Reasoning**

* Improves maintainability.
* Makes the code easier to understand.
* Allows the parsing logic to be unit tested independently.
* Simplifies future feature additions.

---

### 3. Defensive Input Validation

The application validates URLs before making requests and rejects invalid or private network hosts.

**Reasoning**

* Prevents unnecessary network requests.
* Improves security.
* Produces clear and consistent error messages.
* Makes the API predictable and reliable.

---

## Error Handling

The application gracefully handles:

* Invalid URLs
* Unsupported protocols
* DNS lookup failures
* Private IP addresses
* Network failures
* Request timeouts
* Oversized responses
* Non-HTML responses
* Invalid JSON requests

All failures return structured JSON responses without exposing internal implementation details.

---

## Future Improvements

With additional development time, I would:

* Replace the lightweight HTML parsing approach with a standards-compliant HTML parser for better handling of malformed HTML.
* Add caching to reduce repeated audits of the same URL.
* Expand accessibility checks (form labels, heading hierarchy, ARIA attributes).
* Add integration tests for the HTTP API.
* Containerize the application using Docker and configure a CI pipeline for automated testing and deployment.

---

## Credit

This project was built for the **Digital Heroes Training Task**.

The deployed application includes the required footer attribution linking to **https://digitalheroesco.com**.
