package cash.moneyflow.moneyflow.banknotify;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Turns one bank notification into a structured operation via the OpenAI Responses API. */
final class BankNotifyParser {
    private static final String ENDPOINT = "https://api.openai.com/v1/responses";
    static final String NO_CATEGORY = "none";

    /** The request did not go through; keep the notification and try again later. */
    static final class RetryException extends Exception {
        RetryException(String message) {
            super(message);
        }
    }

    /** The answer cannot be used; retrying the same notification will not help. */
    static final class BadAnswerException extends Exception {
        BadAnswerException(String message) {
            super(message);
        }
    }

    private BankNotifyParser() {}

    static JSONObject parse(BankNotifyConfig config, String title, String text, long postedAt)
        throws RetryException, BadAnswerException {
        JSONObject body;
        try {
            body = buildRequest(config, title, text, postedAt);
        } catch (Exception e) {
            throw new BadAnswerException("Не удалось собрать запрос: " + e.getMessage());
        }
        String response = post(config.apiKey, body.toString());
        return readAnswer(response);
    }

    private static JSONObject buildRequest(BankNotifyConfig config, String title, String text, long postedAt)
        throws Exception {
        JSONObject request = new JSONObject();
        request.put("model", config.model);
        request.put("store", false);
        request.put("instructions", instructions(config));
        String when = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(new Date(postedAt));
        request.put("input", "Received: " + when + "\nTitle: " + title + "\nText: " + text);
        if (isReasoningModel(config.model)) {
            request.put("reasoning", new JSONObject().put("effort", "low"));
        }
        JSONObject format = new JSONObject();
        format.put("type", "json_schema");
        format.put("name", "bank_operation");
        format.put("strict", true);
        format.put("schema", schema(config));
        request.put("text", new JSONObject().put("format", format));
        return request;
    }

    private static boolean isReasoningModel(String model) {
        String m = model.toLowerCase(Locale.ROOT);
        return m.startsWith("gpt-5") || m.startsWith("gpt-6") || m.startsWith("o1") || m.startsWith("o3") || m.startsWith("o4");
    }

    private static String instructions(BankNotifyConfig config) {
        StringBuilder sb = new StringBuilder();
        sb.append("You read one push notification or SMS from a Belarusian bank and extract the money operation it reports.\n")
            .append("Set is_transaction=false for anything that is not a completed money movement: one-time codes, ")
            .append("confirmations, ads and offers, declined/failed/cancelled operations, login or security alerts, ")
            .append("balance-only messages. Then fill the other fields with empty values (amount \"0\", currency \"\", ")
            .append("merchant \"\", category_id \"none\", nulls where allowed).\n")
            .append("type: expense for purchases, payments, cash withdrawals, outgoing transfers and fees; ")
            .append("income for incoming transfers, salary, refunds, cashback and top-ups.\n")
            .append("kind: purchase for payments to shops, services, bills, fines, taxes, phone or card top-ups; ")
            .append("cash_withdrawal for ATM or cash desk withdrawals (Vydacha nalichnyh, Снятие наличных); ")
            .append("transfer for card-to-card or account transfers in either direction (Перевод, TRANSFERS, P2P) ")
            .append("and for incoming credits that name no payer or source (a bare Postuplenie / Зачисление / Поступление); ")
            .append("other for refunds, cashback, interest, explicitly named salary, bank fees and anything else.\n")
            .append("amount: the operation amount as a positive decimal with a dot, e.g. 12.50.\n")
            .append("currency: ISO 4217 code of that amount (BYN for BYN, Br, руб or бел. руб).\n")
            .append("account_amount and account_currency: only if the text also shows a different amount actually ")
            .append("debited or credited in the card's own currency; otherwise null.\n")
            .append("card_last4: last 4 digits of the card or account if present, else null. ")
            .append("Cards may be written shortened, e.g. \"Карта 9.1491\" means card_last4 1491.\n")
            .append("Never take the remaining balance (Остаток) as the amount. A minus sign only marks a debit; amount stays positive.\n")
            .append("SMS may be in transliterated Russian (Oplata = payment, Spisanie = debit, Postuplenie = credit, Summa = amount, Ostatok = balance, Otkaz = declined). ")
            .append("For a foreign amount like \"12349.00 RUR (455.68 BYN)\" the amount is 12349.00 RUB and account_amount 455.68 BYN. Use RUB for RUR.\n")
            .append("merchant: a short title for the record: the shop or service name, or for transfers ")
            .append("\"Перевод от <name>\" / \"Перевод <name>\". Keep the original language, never include card numbers or balances.\n")
            .append("category_id: the id of the best fitting category of the matching type from the lists below, ")
            .append("or \"none\" if nothing fits.\n");
        sb.append("\nExpense categories (id: title):\n");
        for (BankNotifyConfig.Category c : config.expenseCategories) {
            sb.append(c.id).append(": ").append(c.title).append('\n');
        }
        sb.append("\nIncome categories (id: title):\n");
        for (BankNotifyConfig.Category c : config.incomeCategories) {
            sb.append(c.id).append(": ").append(c.title).append('\n');
        }
        return sb.toString();
    }

    private static JSONObject schema(BankNotifyConfig config) throws Exception {
        JSONArray categoryIds = new JSONArray();
        for (BankNotifyConfig.Category c : config.expenseCategories) categoryIds.put(c.id);
        for (BankNotifyConfig.Category c : config.incomeCategories) categoryIds.put(c.id);
        categoryIds.put(NO_CATEGORY);

        JSONObject props = new JSONObject();
        props.put("is_transaction", new JSONObject().put("type", "boolean"));
        props.put("type", new JSONObject().put("type", "string").put("enum", new JSONArray().put("expense").put("income")));
        props.put("kind", new JSONObject().put("type", "string").put("enum",
            new JSONArray().put("purchase").put("cash_withdrawal").put("transfer").put("other")));
        props.put("amount", new JSONObject().put("type", "string"));
        props.put("currency", new JSONObject().put("type", "string"));
        props.put("account_amount", nullableString());
        props.put("account_currency", nullableString());
        props.put("card_last4", nullableString());
        props.put("merchant", new JSONObject().put("type", "string"));
        props.put("category_id", new JSONObject().put("type", "string").put("enum", categoryIds));

        JSONArray required = new JSONArray();
        for (java.util.Iterator<String> it = props.keys(); it.hasNext(); ) required.put(it.next());

        return new JSONObject()
            .put("type", "object")
            .put("additionalProperties", false)
            .put("properties", props)
            .put("required", required);
    }

    private static JSONObject nullableString() throws Exception {
        return new JSONObject().put("type", new JSONArray().put("string").put("null"));
    }

    private static String post(String apiKey, String body) throws RetryException {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(ENDPOINT).openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(60000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setRequestProperty("Authorization", "Bearer " + apiKey);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(body.getBytes(StandardCharsets.UTF_8));
            }
            int code = conn.getResponseCode();
            InputStream stream = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
            String response = stream == null ? "" : readAll(stream);
            if (code >= 400) {
                throw new RetryException(describeError(code, response));
            }
            return response;
        } catch (RetryException e) {
            throw e;
        } catch (Exception e) {
            throw new RetryException("Нет связи с OpenAI (проверь интернет и VPN): " + e.getClass().getSimpleName());
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String describeError(int code, String response) {
        String errorCode = "";
        String message = "";
        try {
            JSONObject error = new JSONObject(response).optJSONObject("error");
            if (error != null) {
                errorCode = error.optString("code", "");
                message = error.optString("message", "");
            }
        } catch (Exception ignored) {
        }
        if ("credit_balance_exhausted".equals(errorCode) || "insufficient_quota".equals(errorCode)) {
            return "Кредиты OpenAI закончились — уведомления подождут до пополнения";
        }
        if (code == 401) return "Неверный ключ OpenAI";
        if (code == 403) return "OpenAI отказал в доступе (регион/VPN?): " + message;
        if (code == 429) return "Слишком много запросов, повторю позже";
        if (code == 404 || "model_not_found".equals(errorCode)) return "Модель недоступна: " + message;
        return "OpenAI " + code + ": " + (message.isEmpty() ? response : message);
    }

    private static JSONObject readAnswer(String response) throws BadAnswerException {
        try {
            JSONObject json = new JSONObject(response);
            JSONArray output = json.optJSONArray("output");
            if (output != null) {
                for (int i = 0; i < output.length(); i++) {
                    JSONObject item = output.optJSONObject(i);
                    if (item == null || !"message".equals(item.optString("type"))) continue;
                    JSONArray content = item.optJSONArray("content");
                    if (content == null) continue;
                    for (int j = 0; j < content.length(); j++) {
                        JSONObject part = content.optJSONObject(j);
                        if (part == null) continue;
                        if ("output_text".equals(part.optString("type"))) {
                            return new JSONObject(part.optString("text"));
                        }
                        if ("refusal".equals(part.optString("type"))) {
                            throw new BadAnswerException("Модель отказалась: " + part.optString("refusal"));
                        }
                    }
                }
            }
            throw new BadAnswerException("Пустой ответ модели (status " + json.optString("status") + ")");
        } catch (BadAnswerException e) {
            throw e;
        } catch (Exception e) {
            throw new BadAnswerException("Не удалось прочитать ответ модели");
        }
    }

    private static String readAll(InputStream stream) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = stream.read(buf)) != -1) out.write(buf, 0, n);
        return out.toString("UTF-8");
    }
}
