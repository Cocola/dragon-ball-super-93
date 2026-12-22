    // Opponents share an inverse table. Pick a free display ID only after
    // both patches are installed. Beerus, Broly and Frieza reserve different
    // combinations of 123..127. Both retreat routes can share one inverse.
    const retreats = entries.filter(entry => entry.motion?.retreat);
    if (retreats.length) {
      const inverse = 0x14f140;
      const alias = [127, 126, 123].find(id => !output[inverse + id]);
      if (!alias) throw Error('No unused retreat display.');
      output[inverse + alias] = 11;
      for (const { motion } of retreats) {
        const { slot, graphics, mapping, operands } = motion.retreat;
        // The compiler stored the detached cel in unused display 127.
        const pivot = 0x28000 + slot * 256;
        for (const [table, size, source] of [[graphics, 2, 127], [mapping, 3, 127], [pivot, 2, 11]]) {
          output.copyWithin(table + alias * size, table + source * size, table + (source + 1) * size);
        }
        for (const operand of operands) {
          if (output[operand] !== 127) throw Error('Invalid retreat selector.');
          output[operand] = alias;
        }
      }
    }
    for (const { motion } of entries) {
      if (!motion?.hero) continue;
      for (const [id, physical] of [[121, 75], [123, 11]]) {
        const address = 0x14ed40 + id;
        if (output[address] && output[address] !== physical) throw Error('Conflicting hero display.');
        output[address] = physical;
      }
    }
