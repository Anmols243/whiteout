    const { issues, hero, random, misses, abstention } = replay.manifest;
    const scenes = { hero, random, worst: misses[0], abstention };
    const slots = new Map(issues.map(slot => [slot.issue, slot]));
    const notes = {
      hero: "Featured winter night. Cedar checks the saved forecast before release.",
      random: "Seeded random day from the saved winter, selected by date hash.",
      worst: "Review case from the saved winter. Reveal the reading to see why it was selected.",
      abstention: "Four consecutive hourly readings are required. A gap can lead Cedar to withhold the forecast.",
    };
    let history, actual, active, scene, revision = 0;
