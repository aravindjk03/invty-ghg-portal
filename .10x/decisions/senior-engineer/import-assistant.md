# Senior: import-assistant
Gemini `responseJsonSchema` with integer columns (-1 = none) and an enum of the sent keys plus "none". Page sends row indices it chose; AI header row must be one of them. Apply AI columns only for sheets the rules read nothing from (rules stay authoritative where they worked); apply AI keys only to lines with no source; confidence 'check'.
