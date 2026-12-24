    // Opponents share an inverse table. Pick a free display ID only after
    // both patches are installed. Beerus, Broly and Frieza reserve different
    // combinations of 123..127. Both retreat routes can share one inverse.
    const retreats = entries.filter(entry => entry.motion?.retreat);
    if (retreats.length) {
      const inverse = 0x14f140;
      const alias = [127, 126, 123].find(id => !output[inverse + id]);
      if (!alias) throw Error('No unused retreat display.');
      output[inverse + alias] = 11;
      // Beerus already maps 125 to 9. Two Freezers may occupy 125 and 126.
      const descent = [125, 126, 123].find(id => !output[inverse + id] || output[inverse + id] === 9);
      if (!descent) throw Error('No unused descent display.');
      output[inverse + descent] = 9;
      for (const { motion } of retreats) {
        const { slot, graphics, mapping, operands } = motion.retreat;
        // The compiler stored the detached cel in unused display 127.
        const pivot = 0x28000 + slot * 256;
        for (const [table, size, source] of [[graphics, 2, 127], [mapping, 3, 127], [pivot, 2, 11]]) {
          output.copyWithin(table + alias * size, table + source * size, table + (source + 1) * size);
        }
        const { source: fall, landing } = motion.retreat;
        for (const [table, size, source] of [[graphics, 2, fall], [mapping, 3, fall], [pivot, 2, 9]]) {
          output.copyWithin(table + descent * size, table + source * size, table + (source + 1) * size);
        }
        for (const operand of landing) {
          if (output[operand] !== fall) throw Error('Invalid landing selector.');
          output[operand] = descent;
        }
        for (const operand of operands) {
          if (output[operand] !== 127) throw Error('Invalid retreat selector.');
          output[operand] = alias;
        }
      }
    }
    for (const { motion } of entries) {
      if (motion?.landingOnly === 124) {
        const address = 0x14ed40 + 124;
        if (output[address] && output[address] !== 9) throw Error('Conflicting descent display.');
        output[address] = 9;
      }
      if (!motion?.hero) continue;
      for (const [id, physical] of [[121, 75], [123, 11], [124, 9]]) {
        const address = 0x14ed40 + id;
        if (output[address] && output[address] !== physical) throw Error('Conflicting hero display.');
        output[address] = physical;
      }
    }
