import { Controller, Get, Param, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { Roles } from '../../common/decorators/roles.decorator';
import { contentDispositionAttachment } from '../../common/http-filename';
import { IntegrationDocsService } from './integration-docs.service';

/**
 * Read-only preserved documentation access (Vega, Lakshmi, integration
 * contracts). Never writes or modifies the underlying files.
 */
@ApiTags('integration-docs')
@Controller('integration-docs')
export class IntegrationDocsController {
  constructor(private readonly docs: IntegrationDocsService) {}

  @Get()
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List preserved Vega / Lakshmi / integration documents with checksums' })
  list() {
    return this.docs.list();
  }

  @Get(':key/content')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Read the text content of a preserved document (read-only)' })
  content(@Param('key') key: string) {
    return this.docs.getContent(key);
  }

  @Get(':key/download')
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'Download a preserved document (read-only stream)' })
  download(@Param('key') key: string, @Res() res: Response) {
    const { entry, absolutePath } = this.docs.getForDownload(key);
    res.setHeader('Content-Disposition', contentDispositionAttachment(entry.fileName, 'integration-doc'));
    res.sendFile(absolutePath);
  }
}
