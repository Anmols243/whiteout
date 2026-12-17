      const { history, recorded, policyInputs } = data;
      let features = null;
      if (policyInputs) {
        // Reconstruct issue-time inputs for Cedar. The probability comes from the saved decision.
        const [three, , one, now] = history;
        const hourIST = new Date(Date.parse(issue) + 19800000).getUTCHours();
        const angle = 2 * Math.PI * hourIST / 24;
        features = [
          now.metres, now.metres - one.metres, now.metres - three.metres,
          Number(now.low), Number(now.high), policyInputs.spread, policyInputs.wind,
          Math.sin(angle), Math.cos(angle),
        ];
      }
      current = { issue, digest, features, history, recorded };
      return { issue, digest, history };
