package cash.moneyflow.moneyflow.banknotify;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Hides full card and account numbers before anything is stored or sent. */
final class BankNotifyMask {
    // 12-19 digits, optionally split by spaces or dashes: a full card number.
    private static final Pattern CARD = Pattern.compile("(?<!\\d)(?:\\d[ -]?){11,18}\\d(?!\\d)");
    // Belarusian IBAN: BY + 2 check digits + 4 bank chars + 20 digits.
    private static final Pattern IBAN = Pattern.compile("\\bBY\\d{2}[A-Z0-9]{4}\\d{16}(\\d{4})\\b");

    private BankNotifyMask() {}

    static String mask(String input) {
        if (input == null || input.isEmpty()) return "";
        String result = IBAN.matcher(input).replaceAll("BY…$1");
        Matcher m = CARD.matcher(result);
        StringBuffer sb = new StringBuffer();
        while (m.find()) {
            String digits = m.group().replaceAll("[ -]", "");
            m.appendReplacement(sb, "*" + digits.substring(digits.length() - 4));
        }
        m.appendTail(sb);
        return sb.toString();
    }
}
