import { generateSalesReportWorkbook, ALL_COLUMNS } from '../services/salesReportService.js';
import { User } from '../models/User.js';

export async function getSalesReportMetadataController(_req, res, next) {
  try {
    const staff = await User.find({ role: 'salesperson', active: true })
      .select('_id name email phone')
      .sort({ name: 1 })
      .lean();

    res.json({
      columns: ALL_COLUMNS,
      staff,
    });
  } catch (err) {
    next(err);
  }
}

export async function exportSalesReportController(req, res, next) {
  try {
    const {
      period = 'all_time',
      year,
      month,
      dateBasis = 'created',
      staffId = 'all',
      statuses = [],
      columns,
    } = req.body;

    const workbook = await generateSalesReportWorkbook({
      period,
      year,
      month,
      dateBasis,
      staffId,
      statuses,
      columns,
    });

    const monthNames = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];
    let filenameSuffix = 'All_Time';
    if (period === 'monthly' && year && month) {
      filenameSuffix = `${monthNames[Number(month) - 1]}_${year}`;
    }
    const filename = `EduFinix_Sales_Report_${filenameSuffix}.xlsx`;

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Edufinix-Filename', filename);

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    next(err);
  }
}
