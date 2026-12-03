# Office HR Leave AI Agent (with HR Approval Loop)

An autonomous conversational AI assistant built with **Node.js**, **Express**, **Cohere LLM (Tool Use)**, and **Nodemailer**. Employees can ask natural-language questions about leave policies, holidays, and leave balances, submit leave requests with confirmation, and receive real-time AI chat notifications when HR approves or rejects their leave.


## Architecture Diagram

```text
+-----------------------------------------------------------------------------+
|                         Frontend (public/index.html)                        |
|  - Minimal Office Chat Assistant UI                                         |
|  - Interactive Confirm/Cancel cards & 3s polling for HR decision updates    |
+--------------------------------------+--------------------------------------+
                                       | POST /api/chat & GET /api/notifications
                                       v
+-----------------------------------------------------------------------------+
|                        Express Backend (server.js)                          |
|  - /api/chat          -> Employee conversation with Cohere Agent            |
|  - /api/hr/decision   -> HR Approve/Reject webhook (email links / REST)     |
|  - /api/notifications -> Pushes HR approval/rejection replies to chat UI    |
+--------------------------------------+--------------------------------------+
                                       |
                                       v
+-----------------------------------------------------------------------------+
|               Cohere Agent Orchestrator (services/cohereAgent.js)           |
|  - Model: command-a-03-2025                                                 |
|  - Enforces: Check -> Summarize -> Confirm -> Email HR -> Notify Decision   |
+---+----------------------------------+----------------------------------+---+
    | (1) Decides Tool Call            | (2) Executes Tool                |
    v                                  v                                  |
+-------------------+      +-----------------------+      +---------------+---+
|   Policy & Data   |      |   Confirmation Gate   |      |  Action & Email   |
| (services/        |      |                       |      |                   |
|   leaveData)|     |      |   (Pending State Map) |      | (services/email..)|
|-------------------|      |-----------------------|      |-------------------|
| - getLeaveBalance |      | - Stores draft leave  |      | - deductAndRecord |
| - getHolidays     |      | - Blocks submission   |      | - Sends Approve / |
| - getLeavePolicy  |      |   until user confirms |      |   Reject links    |
| - decideLeaveApp  |      | - Refunds on Reject   |      | - Notifies chat   |
+-------------------+      +-----------------------+      +-------------------+
```

## End-to-End Flow
1. **User Query:** Employee asks to apply for leave (e.g., *"Apply 2 days of casual leave on Dec 10–11"*).
2. **Tool Checks:** Cohere autonomously invokes `check_leave_balance`, `check_holidays`, and `check_leave_policy`.
3. **Employee Confirmation:** The agent calls `stage_leave_application` and displays a confirmation card.
4. **HR Notification Email:** Once the employee clicks **Confirm & Submit**, the leave is recorded as `PENDING_HR_APPROVAL` and emailed to HR with one-click **Approve Leave** and **Reject Leave** buttons.
5. **HR Decision -> Chat Assistant Reply:** When HR clicks **Approve** or **Reject** (or calls `POST /api/hr/decision`), the balance is refunded if rejected, Cohere generates a status update message, and the employee's chat assistant automatically displays the HR decision.

## Setup & Installation

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Set `COHERE_API_KEY` (and optional `SMTP_*` credentials; if omitted, approve/reject URLs are printed in the server console).

3. **Start the server:**
   ```bash
   npm start
   ```
   Open `http://localhost:3000`.
