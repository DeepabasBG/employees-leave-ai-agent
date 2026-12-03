import { CohereClientV2 } from "cohere-ai";
import { getLeaveBalance, getHolidays, getLeavePolicy, deductAndRecordLeave } from "./leaveData.js";
import { sendLeaveConfirmationEmail } from "./emailService.js";

const cohere = new CohereClientV2({
  token: process.env.COHERE_API_KEY
});

const sessions = new Map();

const tools = [
  {
    type: "function",
    function: {
      name: "check_leave_balance",
      description: "Get the current casual, sick, and earned leave balance for the employee.",
      parameters: {
        type: "object",
        properties: {},
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "check_holidays",
      description: "Get the list of official company holidays for 2026. Optionally filter by month number (1-12).",
      parameters: {
        type: "object",
        properties: {
          month: {
            type: "integer",
            description: "Month number from 1 to 12 (optional)"
          }
        },
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "check_leave_policy",
      description: "Retrieve company rules and policies for casual, sick, earned, or general leave.",
      parameters: {
        type: "object",
        properties: {
          category: {
            type: "string",
            description: "One of: casual, sick, earned, general, or all"
          }
        },
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "stage_leave_application",
      description: "Prepare a leave application and ask the employee for explicit confirmation before submitting. Always call this instead of applying directly.",
      parameters: {
        type: "object",
        properties: {
          leaveType: { type: "string", enum: ["casual", "sick", "earned"] },
          startDate: { type: "string", description: "YYYY-MM-DD format" },
          endDate: { type: "string", description: "YYYY-MM-DD format" },
          days: { type: "number", description: "Total working days requested" },
          reason: { type: "string", description: "Reason for taking leave" }
        },
        required: ["leaveType", "startDate", "endDate", "days", "reason"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "confirm_and_submit_leave",
      description: "Finalize and submit the staged leave application for HR approval ONLY AFTER the user explicitly replies yes/confirm.",
      parameters: {
        type: "object",
        properties: {
          confirmed: { type: "boolean", description: "Must be true only if user confirmed" }
        },
        required: ["confirmed"]
      }
    }
  }
];

const SYSTEM_PROMPT = `You are a helpful, concise Office HR Leave Assistant for Arjun Sharma (Employee ID: EMP101).
Today's date is December 3, 2026.

Rules you MUST follow:
1. Always use your tools to check leave balances, holidays, and policies before answering or staging a leave request. Never guess balances or dates.
2. When an employee wants to apply for leave:
   - First check their balance, holidays overlapping those dates, and relevant leave policy.
   - Verify they have enough balance and follow policy rules.
   - Call 'stage_leave_application' with exact details, then clearly summarize the leave details (Type, Dates, Days, Reason, Remaining Balance after deduction) and ask the employee to confirm.
3. NEVER submit a leave without explicit confirmation from the user in the following turn.
4. Once the user confirms, call 'confirm_and_submit_leave' to submit the request to HR/Manager for approval and let the employee know it has been sent to HR and they will be notified here once HR approves or rejects it.`;

function ensureSession(sessionId) {
  const sid = sessionId || "default-session";
  if (!sessions.has(sid)) {
    sessions.set(sid, {
      messages: [{ role: "system", content: SYSTEM_PROMPT }],
      pendingLeave: null,
      inbox: []
    });
  }
  return sessions.get(sid);
}

export async function processChatMessage(sessionId, userMessage) {
  const sid = sessionId || "default-session";
  const session = ensureSession(sid);
  session.messages.push({ role: "user", content: userMessage });

  let uiAction = null;

  while (true) {
    const response = await cohere.chat({
      model: "command-a-03-2025",
      messages: session.messages,
      tools
    });

    const assistantMessage = response.message;
    session.messages.push(assistantMessage);

    if (!assistantMessage.toolCalls || assistantMessage.toolCalls.length === 0) {
      return {
        reply: assistantMessage.content?.[0]?.text || "How can I assist you with your leave today?",
        uiAction
      };
    }

    for (const toolCall of assistantMessage.toolCalls) {
      const fnName = toolCall.function.name;
      const args = JSON.parse(toolCall.function.arguments || "{}");
      let toolResult;

      try {
        if (fnName === "check_leave_balance") {
          toolResult = getLeaveBalance("EMP101");
        } else if (fnName === "check_holidays") {
          toolResult = getHolidays(args.month);
        } else if (fnName === "check_leave_policy") {
          toolResult = getLeavePolicy(args.category);
        } else if (fnName === "stage_leave_application") {
          const bal = getLeaveBalance("EMP101").balances[args.leaveType];
          if (bal < args.days) {
            toolResult = { error: `Insufficient ${args.leaveType} balance (${bal} days available, ${args.days} requested).` };
          } else {
            session.pendingLeave = args;
            uiAction = { type: "CONFIRM_LEAVE", details: args };
            toolResult = {
              status: "STAGED_AWAITING_USER_CONFIRMATION",
              stagedDetails: args,
              currentBalance: bal
            };
          }
        } else if (fnName === "confirm_and_submit_leave") {
          if (!session.pendingLeave) {
            toolResult = { error: "No pending leave application found to confirm." };
          } else if (!args.confirmed) {
            session.pendingLeave = null;
            toolResult = { status: "CANCELLED_BY_USER" };
          } else {
            const record = deductAndRecordLeave({
              employeeId: "EMP101",
              ...session.pendingLeave
            });
            const emailStatus = await sendLeaveConfirmationEmail(record, sid);
            session.pendingLeave = null;
            uiAction = { type: "LEAVE_SUBMITTED", record };
            toolResult = {
              status: "SUBMITTED_PENDING_HR_APPROVAL",
              application: record,
              emailNotification: emailStatus
            };
          }
        } else {
          toolResult = { error: `Unknown tool: ${fnName}` };
        }
      } catch (err) {
        toolResult = { error: err.message };
      }

      session.messages.push({
        role: "tool",
        toolCallId: toolCall.id,
        content: JSON.stringify(toolResult)
      });
    }
  }
}

export async function notifyHrDecision(sessionId, application) {
  const session = ensureSession(sessionId);
  const eventNote = `HR Update for leave ${application.applicationId} (${application.leaveType}, ${application.startDate} to ${application.endDate}): Status is now ${application.status}.${application.hrNote ? ` HR Note: ${application.hrNote}.` : ""} Current ${application.leaveType} balance: ${application.remainingBalance} day(s).`;

  session.messages.push({ role: "user", content: `[SYSTEM_HR_EVENT] ${eventNote}` });

  const response = await cohere.chat({
    model: "command-a-03-2025",
    messages: session.messages
  });

  const reply =
    response.message?.content?.[0]?.text ||
    `HR Update: Your leave application (${application.applicationId}) has been ${application.status.toLowerCase()} by HR.`;

  session.messages.push(response.message);
  session.inbox.push({
    reply,
    uiAction: { type: "HR_DECISION", record: application }
  });

  return reply;
}

export function pollSessionNotifications(sessionId) {
  const session = sessions.get(sessionId || "default-session");
  if (!session || !session.inbox || session.inbox.length === 0) return [];
  const items = [...session.inbox];
  session.inbox = [];
  return items;
}
